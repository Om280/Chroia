//! Collection analysis: every image contributes one equal-mass histogram, the pool is clustered once.
use crate::color::*;
use crate::image_io::{self, metric, Pixel, Sample};
use crate::palette::{similarity, transport};
use crate::rng::Rng;
use rayon::prelude::*;
use std::collections::BTreeMap;

#[cfg_attr(feature = "python", derive(pyo3::IntoPyObject))]
#[derive(Clone, Debug)]
pub struct Cluster {
    pub hex: String,
    pub l: f64,
    pub c: f64,
    pub h: f64,
    pub weight: f64,
    pub salience: f64,
    pub image_share: f64,
    pub x: f64,
    pub y: f64,
    pub image_index: usize,
}

#[cfg_attr(feature = "python", derive(pyo3::IntoPyObject))]
#[derive(Clone, Debug)]
pub struct ImageInfo {
    pub ok: bool,
    pub error: Option<String>,
    pub width: u32,
    pub height: u32,
    pub fit: f64,
}

#[cfg_attr(feature = "python", derive(pyo3::IntoPyObject))]
#[derive(Clone, Debug)]
pub struct Family {
    pub name: &'static str,
    pub weight: f64,
}

#[cfg_attr(feature = "python", derive(pyo3::IntoPyObject))]
#[derive(Clone, Debug)]
pub struct Analysis {
    pub clusters: Vec<Cluster>,
    pub images: Vec<ImageInfo>,
    pub families: Vec<Family>,
    pub lightness: f64,
    pub chroma: f64,
    pub contrast: f64,
    pub temperature: f64,
    pub cohesion: f64,
}

/// Decoded pixels held at once, so a large collection cannot exhaust memory.
const DECODE_BUDGET: u64 = 100_000_000;
/// Centroids closer than this (metric space) are one colour to the eye.
const SAME_COLOUR: f64 = 0.04;
/// A cluster this far from every other must cover at least 0.1 % of one image, mostly as solid area, or it is noise.
/// The bar drops for stranger colours: a vermilion seal on snow counts at a third of that.
const TYPICAL_GAP: f64 = 0.1;
const MIN_PRESENCE: f64 = 0.001;

/// Members further than this from their centroid do not shape its representative colour.
const STRAY: f64 = 0.15;

/// Additive statistics of one histogram cell. Fixed point, so pooling does not depend on image order.
#[derive(Clone, Copy, Default)]
struct Bin {
    area: i64,
    flat: i64,
    lab: [i64; 3],
    x: i64,
    y: i64,
    r2: i64,
}

const ONE: f64 = (1u64 << 40) as f64;

impl Bin {
    fn add(&mut self, o: &Bin) {
        self.area += o.area;
        self.flat += o.flat;
        for k in 0..3 {
            self.lab[k] += o.lab[k];
        }
        self.x += o.x;
        self.y += o.y;
        self.r2 += o.r2;
    }

    fn mean(&self) -> V3 {
        self.lab.map(|v| v as f64 / self.area.max(1) as f64)
    }
}

type Histogram = BTreeMap<[i16; 3], Bin>;

fn histogram(pixels: &[Pixel]) -> Histogram {
    let mut bins = Histogram::new();
    let unit = ONE / pixels.len() as f64;
    for p in pixels {
        let lab = to_oklab(p.rgb);
        let key = metric(lab).map(|v| (v / 0.025).round() as i16);
        let (x, y) = (p.x as f64, p.y as f64);
        bins.entry(key).or_default().add(&Bin {
            area: unit as i64,
            flat: (unit * p.flat as f64) as i64,
            lab: lab.map(|v| (unit * v) as i64),
            x: (unit * x) as i64,
            y: (unit * y) as i64,
            r2: (unit * (x * x + y * y)) as i64,
        });
    }
    bins
}

fn nearest(p: V3, centroids: &[V3]) -> (usize, f64) {
    let mut best = (0, f64::MAX);
    for (k, c) in centroids.iter().enumerate() {
        let d = (p[0] - c[0]).powi(2) + (p[1] - c[1]).powi(2) + (p[2] - c[2]).powi(2);
        if d < best.1 {
            best = (k, d);
        }
    }
    best
}

/// Weighted k-means with greedy k-means++ seeding. Returns centroids and their total weights.
fn kmeans(points: &[(V3, f64)], k: usize, seed: u64) -> Vec<(V3, f64)> {
    let mut rng = Rng::new(seed);
    let mut draw = |mass: &[f64]| {
        let mut t = rng.f64() * mass.iter().sum::<f64>();
        mass.iter()
            .position(|m| {
                t -= m;
                t < 0.0
            })
            .unwrap_or(mass.len() - 1)
    };
    let weights: Vec<f64> = points.iter().map(|p| p.1).collect();
    let mut centroids = vec![points[draw(&weights)].0];
    let mut d2: Vec<f64> = points.iter().map(|p| nearest(p.0, &centroids).1).collect();
    while centroids.len() < k {
        let mass: Vec<f64> = d2.iter().zip(&weights).map(|(d, w)| d * w).collect();
        if mass.iter().sum::<f64>() <= 0.0 {
            break;
        }
        let tries = [0; 4].map(|_| points[draw(&mass)].0);
        let (next, cost) = tries
            .par_iter()
            .map(|c| {
                let cost: Vec<f64> = points
                    .iter()
                    .zip(&d2)
                    .map(|(p, d)| d.min(nearest(p.0, &[*c]).1))
                    .collect();
                (*c, cost)
            })
            .min_by(|a, b| {
                let total = |c: &[f64]| c.iter().zip(&weights).map(|(d, w)| d * w).sum::<f64>();
                total(&a.1).total_cmp(&total(&b.1))
            })
            .unwrap_or((tries[0], d2.clone()));
        centroids.push(next);
        d2 = cost;
    }
    let mut totals = vec![0.0; centroids.len()];
    for _ in 0..40 {
        let owner: Vec<usize> = points
            .par_iter()
            .with_min_len(512)
            .map(|p| nearest(p.0, &centroids).0)
            .collect();
        let mut sums = vec![[0.0; 3]; centroids.len()];
        totals.fill(0.0);
        for ((p, w), &k) in points.iter().zip(&owner) {
            totals[k] += w;
            for i in 0..3 {
                sums[k][i] += w * p[i];
            }
        }
        let mut moved = 0.0f64;
        for (k, c) in centroids.iter_mut().enumerate() {
            if totals[k] > 0.0 {
                let next = sums[k].map(|s| s / totals[k]);
                moved = moved.max(dist(*c, next));
                *c = next;
            }
        }
        if moved < 1e-4 {
            break;
        }
    }
    let mut out: Vec<_> = centroids.into_iter().zip(totals).collect();
    out.retain(|c| c.1 > 0.0);
    out
}

/// Joins the perceptually closest centroids until none read as the same colour and at most `max` remain.
fn merge(mut c: Vec<(V3, f64)>, max: usize) -> Vec<V3> {
    loop {
        let mut best: Option<(f64, f64, usize, usize)> = None;
        for i in 0..c.len() {
            for j in i + 1..c.len() {
                let d = dist(c[i].0, c[j].0);
                // Mostly distance, so a tiny accent far from everything outlives two similar large areas.
                let cost = d * (c[i].1.min(c[j].1)).powf(0.15);
                if best.is_none_or(|b| cost < b.0) {
                    best = Some((cost, d, i, j));
                }
            }
        }
        let Some((_, d, i, j)) = best else { break };
        if c.len() <= max && d >= SAME_COLOUR {
            // The cheapest merge is not necessarily the closest pair.
            let close = (0..c.len())
                .flat_map(|i| (i + 1..c.len()).map(move |j| (i, j)))
                .find(|&(i, j)| dist(c[i].0, c[j].0) < SAME_COLOUR);
            let Some((i, j)) = close else { break };
            join(&mut c, i, j);
        } else {
            join(&mut c, i, j);
        }
    }
    c.into_iter().map(|c| c.0).collect()
}

fn join(c: &mut Vec<(V3, f64)>, i: usize, j: usize) {
    let (b, wb) = c.swap_remove(j);
    let (a, wa) = c[i];
    c[i] = (
        std::array::from_fn(|k| (a[k] * wa + b[k] * wb) / (wa + wb)),
        wa + wb,
    );
}

/// Colour family of an OKLCH colour, for describing a collection in words.
fn family([l, c, h]: V3) -> &'static str {
    if c < ACHROMATIC_FAMILY || l < 0.12 {
        return "neutral";
    }
    if (25.0..100.0).contains(&h) && (l < 0.52 || (c < 0.085 && l < 0.8)) {
        return "brown";
    }
    match h {
        h if h < 15.0 || h >= 345.0 => {
            if l > 0.55 {
                "pink"
            } else {
                "red"
            }
        }
        h if h < 42.0 => {
            if l > 0.72 {
                "pink"
            } else {
                "red"
            }
        }
        h if h < 78.0 => "orange",
        h if h < 118.0 => "yellow",
        h if h < 168.0 => "green",
        h if h < 212.0 => "teal",
        h if h < 285.0 => "blue",
        h if h < 325.0 || l < 0.55 => "purple",
        _ => "pink",
    }
}
const ACHROMATIC_FAMILY: f64 = 0.035;

fn decode_all(images: &[&[u8]]) -> Vec<Result<Sample, String>> {
    let sizes: Vec<u64> = images
        .par_iter()
        .map(|b| image_io::pixel_count(b))
        .collect();
    let mut out = Vec::with_capacity(images.len());
    while out.len() < images.len() {
        let start = out.len();
        let (mut end, mut held) = (start + 1, sizes[start]);
        while end < images.len() && held + sizes[end] <= DECODE_BUDGET {
            held += sizes[end];
            end += 1;
        }
        out.par_extend(images[start..end].par_iter().map(|b| image_io::sample(b)));
    }
    out
}

pub fn analyze(images: &[&[u8]], max_clusters: usize, seed: u64) -> Result<Analysis, String> {
    if images.is_empty() {
        return Err("no images given".into());
    }
    if !(2..=64).contains(&max_clusters) {
        return Err("max_clusters must be between 2 and 64".into());
    }
    let decoded = decode_all(images);
    let samples: Vec<(usize, &Sample)> = decoded
        .iter()
        .enumerate()
        .filter_map(|(i, s)| Some((i, s.as_ref().ok()?)))
        .collect();
    if samples.is_empty() {
        let why = decoded[0].as_ref().err().cloned().unwrap_or_default();
        return Err(if images.len() == 1 {
            why
        } else {
            format!("none of the {} images could be read: {why}", images.len())
        });
    }
    let n = samples.len() as f64;
    let histograms: Vec<Histogram> = samples
        .par_iter()
        .map(|(_, s)| histogram(&s.pixels))
        .collect();
    let mut pool = Histogram::new();
    for (key, bin) in histograms.iter().flatten() {
        pool.entry(*key).or_default().add(bin);
    }

    // Square-root weights keep a huge plain area from drowning a small vivid one; edge blends barely count.
    let points: Vec<(V3, f64)> = pool
        .values()
        .map(|b| {
            let mass = (0.05 * b.area as f64 + 0.95 * b.flat as f64) / ONE / n;
            (metric(b.mean()), mass.sqrt())
        })
        .collect();
    let k = (3 * max_clusters).max(48).min(points.len());
    let mut centroids = merge(kmeans(&points, k, seed), max_clusters);

    // Per image: area, solid area and spatial moments of every cluster.
    let tally = |centroids: &[V3]| -> Vec<Vec<Bin>> {
        histograms
            .par_iter()
            .map(|h| {
                let mut t = vec![Bin::default(); centroids.len()];
                for b in h.values() {
                    t[nearest(metric(b.mean()), centroids).0].add(b);
                }
                t
            })
            .collect()
    };
    let mut tallies = tally(&centroids);
    let presence = |k: usize| {
        tallies
            .iter()
            .map(|t| (0.05 * t[k].area as f64 + 0.95 * t[k].flat as f64) / ONE)
            .fold(0.0, f64::max)
    };
    let solid: Vec<V3> = (0..centroids.len())
        .filter(|&k| {
            let gap = centroids
                .iter()
                .enumerate()
                .filter(|(j, _)| *j != k)
                .map(|(_, c)| dist(*c, centroids[k]))
                .fold(f64::MAX, f64::min);
            presence(k) >= MIN_PRESENCE * (TYPICAL_GAP / gap).powf(1.5).clamp(0.3, 1.5)
        })
        .map(|k| centroids[k])
        .collect();
    if !solid.is_empty() && solid.len() < centroids.len() {
        centroids = solid;
        tallies = tally(&centroids);
    }

    let mass: f64 = pool.values().map(|b| b.area as f64).sum();
    let mean: V3 =
        std::array::from_fn(|i| pool.values().map(|b| b.lab[i] as f64).sum::<f64>() / mass);
    let weights: Vec<f64> = (0..centroids.len())
        .map(|k| tallies.iter().map(|t| t[k].area as f64).sum::<f64>() / mass)
        .collect();

    // Leaning towards chroma and away from the collection's mean keeps cream creamy and mint minty, where a plain
    // mean would turn both to mud.
    let mut targets = vec![([0.0; 3], 0.0); centroids.len()];
    for b in pool.values() {
        let lab = b.mean();
        let (k, d2) = nearest(metric(lab), &centroids);
        // Strays adopted from a discarded speck must not tint their host.
        if d2 > STRAY * STRAY {
            continue;
        }
        let w = (0.2 * b.area as f64 + b.flat as f64)
            * (0.02 + lab[1].hypot(lab[2])).powi(2)
            * (0.05 + dist(metric(lab), metric(mean))).powi(2);
        let t = &mut targets[k];
        t.1 += w;
        for i in 0..3 {
            t.0[i] += w * lab[i];
        }
    }
    let shades: Vec<V3> = (0..centroids.len())
        .map(|k| {
            let mut all = Bin::default();
            tallies.iter().for_each(|t| all.add(&t[k]));
            all.mean()
        })
        .collect();
    let targets: Vec<V3> = targets
        .into_iter()
        .zip(&shades)
        .map(|((sum, w), &shade)| {
            // Overshooting is safe: the result is snapped to a pixel that exists.
            let lean = if w > 0.0 { 1.6 } else { 0.0 };
            metric(std::array::from_fn(|i| {
                shade[i] + lean * (sum[i] / w.max(f64::MIN_POSITIVE) - shade[i])
            }))
        })
        .collect();
    let markers = locate(&samples, &targets);

    let mut clusters: Vec<Cluster> = (0..centroids.len())
        .filter(|&k| weights[k] > 0.0)
        .map(|k| {
            let (image_index, pixel) = markers[k];
            let lab = to_oklab(pixel.rgb);
            let [l, c, h] = lab_to_lch(lab);
            let present = |t: &&Vec<Bin>| t[k].area as f64 >= 0.01 * ONE * 0.999;
            Cluster {
                hex: to_hex(pixel.rgb),
                l,
                c,
                h,
                weight: weights[k],
                salience: salience(lab, mean, weights[k], compactness(&tallies, k)),
                image_share: tallies.iter().filter(present).count() as f64 / n,
                x: pixel.x as f64,
                y: pixel.y as f64,
                image_index,
            }
        })
        .collect();
    clusters.sort_by(|a, b| b.weight.total_cmp(&a.weight).then(a.hex.cmp(&b.hex)));

    // Transport to a pool that contains the image itself understates its distance by (n - 1) / n.
    let outlier: Vec<f64> = tallies
        .par_iter()
        .map(|t| {
            if n == 1.0 {
                return 0.0;
            }
            let total: f64 = t.iter().map(|b| b.area as f64).sum();
            let own: Vec<f64> = t.iter().map(|b| b.area as f64 / total).collect();
            transport(|i, j| dist(shades[i], shades[j]), &own, &weights) * n / (n - 1.0)
        })
        .collect();
    let mut fits = outlier.iter().map(|&d| similarity(d));
    let images = decoded
        .iter()
        .map(|d| match d {
            Ok(s) => ImageInfo {
                ok: true,
                error: None,
                width: s.width,
                height: s.height,
                fit: fits.next().unwrap_or(1.0),
            },
            Err(e) => ImageInfo {
                ok: false,
                error: Some(e.clone()),
                width: 0,
                height: 0,
                fit: 0.0,
            },
        })
        .collect();

    let lch: Vec<(V3, f64)> = pool
        .values()
        .map(|b| (lab_to_lch(b.mean()), b.area as f64 / mass))
        .collect();
    let mut by_name: BTreeMap<&'static str, f64> = BTreeMap::new();
    for (c, w) in &lch {
        *by_name.entry(family(*c)).or_default() += w;
    }
    let mut families: Vec<Family> = by_name
        .into_iter()
        .map(|(name, weight)| Family { name, weight })
        .collect();
    families.sort_by(|a, b| b.weight.total_cmp(&a.weight));

    // Histogram keys sort by lightness first, but bin means within a key may not.
    let mut ls: Vec<(f64, f64)> = lch.iter().map(|(c, w)| (c[0], *w)).collect();
    ls.sort_by(|a, b| a.0.total_cmp(&b.0));
    let percentile = |q: f64| {
        let mut seen = 0.0;
        ls.iter()
            .find(|(_, w)| {
                seen += w;
                seen >= q
            })
            .map_or(0.0, |p| p.0)
    };
    Ok(Analysis {
        clusters,
        images,
        families,
        lightness: mean[0],
        chroma: lch.iter().map(|(c, w)| c[1] * w).sum(),
        contrast: percentile(0.95) - percentile(0.05),
        temperature: mean_temperature(lch.iter().copied()),
        cohesion: similarity(outlier.iter().sum::<f64>() / n),
    })
}

/// 0 when spread over the whole frame, towards 1 when concentrated in one spot; area-weighted over images.
fn compactness(tallies: &[Vec<Bin>], k: usize) -> f64 {
    let (mut sum, mut area) = (0.0, 0.0);
    for b in tallies.iter().map(|t| &t[k]).filter(|b| b.area > 0) {
        let a = b.area as f64;
        let var = b.r2 as f64 / a - (b.x as f64 / a).powi(2) - (b.y as f64 / a).powi(2);
        // A uniform spread over the unit square has variance 1/6.
        sum += a * (1.0 - (var.max(0.0) * 6.0).sqrt()).clamp(0.0, 1.0);
        area += a;
    }
    sum / area.max(1.0)
}

fn salience(lab: V3, mean: V3, weight: f64, compact: f64) -> f64 {
    let chroma = (lab[1].hypot(lab[2]) / 0.2).min(1.0);
    let contrast = (dist(metric(lab), metric(mean)) / 0.55).min(1.0);
    let rarity = 1.0 - weight.sqrt();
    let solid = weight / (weight + 0.0005);
    solid * (0.42 * chroma + 0.33 * contrast + 0.25 * (compact * rarity).sqrt())
}

/// For each target, the real pixel that shows it best: close in colour, in a calm area, not hugging the frame.
fn locate(samples: &[(usize, &Sample)], targets: &[V3]) -> Vec<(usize, Pixel)> {
    let better = |a: (f64, usize, Pixel), b: (f64, usize, Pixel)| {
        let order = a.0.total_cmp(&b.0).then(a.2.rgb.cmp(&b.2.rgb));
        if order.then(a.1.cmp(&b.1)).is_le() {
            a
        } else {
            b
        }
    };
    let per_image: Vec<Vec<(f64, usize, Pixel)>> = samples
        .par_iter()
        .map(|&(index, s)| {
            let mut best = vec![(f64::MAX, index, s.pixels[0]); targets.len()];
            for p in &s.pixels {
                let lab = metric(to_oklab(p.rgb));
                let off_centre = (p.x - 0.5).hypot(p.y - 0.5) as f64;
                let penalty = 0.02 * (1.0 - p.flat as f64) + 0.008 * off_centre;
                for (b, t) in best.iter_mut().zip(targets) {
                    let score = dist(lab, *t) + penalty;
                    if score < b.0 {
                        *b = (score, index, *p);
                    }
                }
            }
            best
        })
        .collect();
    (0..targets.len())
        .map(|k| {
            let best = per_image.iter().map(|b| b[k]).reduce(better).unwrap();
            (best.1, best.2)
        })
        .collect()
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::image_io::tests::png;

    fn run(images: &[&[u8]]) -> Analysis {
        analyze(images, 20, 0).unwrap()
    }
    fn find(a: &Analysis, hex: &str) -> Option<Cluster> {
        let want = parse_hex(hex).unwrap();
        a.clusters
            .iter()
            .find(|c| delta_e(parse_hex(&c.hex).unwrap(), want) < 4.0)
            .cloned()
    }
    fn assert_sane(a: &Analysis) {
        assert!((a.clusters.iter().map(|c| c.weight).sum::<f64>() - 1.0).abs() < 1e-9);
        assert!((a.families.iter().map(|c| c.weight).sum::<f64>() - 1.0).abs() < 1e-9);
        assert!(a.clusters.windows(2).all(|w| w[0].weight >= w[1].weight));
        for c in &a.clusters {
            for v in [c.salience, c.image_share, c.x, c.y] {
                assert!((0.0..=1.0).contains(&v), "{c:?}");
            }
        }
        for v in [a.lightness, a.chroma, a.contrast, a.temperature, a.cohesion] {
            assert!(v.is_finite());
        }
    }
    /// Deterministic per-pixel noise in -1..1.
    fn noise(x: u32, y: u32) -> f64 {
        Rng::new((x as u64) << 32 | y as u64).f64() * 2.0 - 1.0
    }
    fn sea(x: u32, y: u32) -> Rgb {
        let v = 120.0 + 60.0 * y as f64 / 600.0 + 8.0 * noise(x, y);
        [v as u8, (v + 6.0) as u8, (v + 10.0) as u8]
    }

    #[test]
    fn known_areas_are_recovered() {
        let img = png(400, 300, |x, _| match x {
            0..200 => [30, 60, 110],
            200..320 => [235, 225, 200],
            _ => [190, 70, 40],
        });
        let a = run(&[&img]);
        assert_sane(&a);
        assert_eq!(a.clusters.len(), 3, "{:#?}", a.clusters);
        for (hex, area) in [("#1e3c6e", 0.5), ("#ebe1c8", 0.3), ("#be4628", 0.2)] {
            let c = find(&a, hex).unwrap();
            assert_eq!(c.hex, hex);
            assert!((c.weight - area).abs() < 0.01, "{c:?}");
            assert_eq!(c.image_share, 1.0);
        }
        assert_eq!((a.cohesion, a.images[0].fit), (1.0, 1.0));
        assert_eq!(a.families[0].name, "blue");
    }

    #[test]
    fn small_vivid_accent_survives_with_its_true_area_and_place() {
        // 57 x 42 px in 800 x 600 is 0.5 %.
        let boat = |x: u32, y: u32| (600..657).contains(&x) && (400..442).contains(&y);
        let img = png(
            800,
            600,
            |x, y| if boat(x, y) { [214, 40, 30] } else { sea(x, y) },
        );
        for max in [6, 20] {
            for seed in 0..8 {
                let a = analyze(&[&img], max, seed).unwrap();
                let c = find(&a, "#d6281e").unwrap_or_else(|| panic!("{max} {seed} {a:#?}"));
                assert!(c.weight > 0.003 && c.weight < 0.007, "{c:?}");
                assert!(boat((c.x * 800.0) as u32, (c.y * 600.0) as u32), "{c:?}");
                let top = a.clusters.iter().map(|c| c.salience).fold(0.0, f64::max);
                assert_eq!(c.salience, top);
                assert!(a.clusters.len() <= max);
            }
        }
    }

    #[test]
    fn pale_tints_are_not_averaged_into_grey() {
        // Brushy bands of cream, mint and pale blue over a dark field, as in a Van Gogh sky.
        let tints = [[206, 200, 176], [146, 182, 166], [150, 172, 200]];
        let img = png(600, 400, |x, y| {
            let wave = y as f64 + 14.0 * (x as f64 / 40.0).sin();
            let base = if wave > 300.0 {
                [60, 70, 40]
            } else {
                tints[(wave.max(0.0) / 34.0) as usize % 3]
            };
            base.map(|v| (v as f64 + 10.0 * noise(x / 3, y / 3)) as u8)
        });
        let a = run(&[&img]);
        let pool: Vec<_> = a
            .clusters
            .iter()
            .map(|c| crate::compose::PoolColor {
                hex: c.hex.clone(),
                weight: c.weight,
                salience: c.salience,
            })
            .collect();
        let take = crate::compose::Interpretation::True;
        let p = crate::compose::compose(&pool, 5, take, 1.0, 0, &[]).unwrap();
        for t in tints {
            let near = |s: &crate::compose::Swatch| delta_e(parse_hex(&s.hex).unwrap(), t) < 6.0;
            assert!(p.iter().any(near), "{t:?} missing from {p:?}");
        }
    }

    #[test]
    fn accent_in_one_of_many_images_survives() {
        let plain: Vec<Vec<u8>> = (0..20)
            .map(|i| png(200, 150, move |x, y| sea(x + i * 211, y * 4)))
            .collect();
        let lemon = png(200, 150, |x, y| {
            if x < 60 && y < 50 {
                [250, 210, 20]
            } else {
                sea(x, y)
            }
        });
        let mut all: Vec<&[u8]> = plain.iter().map(|p| &p[..]).collect();
        all.push(&lemon);
        let a = run(&all);
        assert_sane(&a);
        let c = find(&a, "#fad214").unwrap();
        assert_eq!(c.image_index, 20);
        assert!((c.image_share - 1.0 / 21.0).abs() < 1e-9);
        assert!((c.weight - 0.1 / 21.0).abs() < 0.001, "{c:?}");
    }

    #[test]
    fn markers_point_at_their_colour() {
        let f = |x: u32, y: u32| [(x / 2) as u8, (y / 2) as u8, 255 - (x / 4 + y / 4) as u8];
        let a = run(&[&png(256, 256, |_, _| [9, 9, 9]), &png(500, 500, f)]);
        assert_sane(&a);
        assert!(a.clusters.len() > 8);
        for c in &a.clusters {
            let at = match c.image_index {
                0 => [9, 9, 9],
                _ => f((c.x * 500.0) as u32, (c.y * 500.0) as u32),
            };
            assert!(
                delta_e(at, parse_hex(&c.hex).unwrap()) < 3.0,
                "{c:?} {at:?}"
            );
        }
    }

    #[test]
    fn images_weigh_the_same_whatever_their_size() {
        let big = png(900, 900, |_, _| [200, 30, 30]);
        let small = png(10, 20, |_, _| [20, 40, 200]);
        let a = run(&[&big, &small]);
        assert!(a.clusters.iter().all(|c| (c.weight - 0.5).abs() < 1e-6));
        assert!(a.cohesion < 0.2, "{}", a.cohesion);
        let same = run(&[&big, &png(50, 50, |_, _| [200, 30, 30])]);
        assert!(same.cohesion > 0.999);
    }

    #[test]
    fn pooling_ignores_image_order_and_is_deterministic() {
        let imgs: Vec<Vec<u8>> = (0..5u32)
            .map(|i| {
                png(90 + i * 31, 120, move |x, y| {
                    [(x * 2) as u8, (y * 2) as u8, (40 * i + x / 3) as u8]
                })
            })
            .collect();
        let pick = |order: &[usize]| {
            let a = run(&order.iter().map(|&i| &imgs[i][..]).collect::<Vec<_>>());
            let mut c: Vec<_> = a
                .clusters
                .iter()
                .map(|c| {
                    (
                        c.hex.clone(),
                        (c.weight * 1e9).round(),
                        order[c.image_index],
                    )
                })
                .collect();
            c.sort_by(|a, b| a.0.cmp(&b.0));
            c
        };
        let base = pick(&[0, 1, 2, 3, 4]);
        assert_eq!(base, pick(&[0, 1, 2, 3, 4]));
        assert_eq!(base, pick(&[4, 2, 0, 3, 1]));
    }

    #[test]
    fn degenerate_inputs() {
        for img in [png(1, 1, |_, _| [7, 8, 9]), png(640, 10, |_, _| [7, 8, 9])] {
            let a = run(&[&img]);
            assert_sane(&a);
            assert_eq!(a.clusters.len(), 1);
            assert_eq!(
                (&a.clusters[0].hex[..], a.clusters[0].weight),
                ("#070809", 1.0)
            );
            assert_eq!(a.contrast, 0.0);
        }
        let good = png(9, 9, |_, _| [7, 8, 9]);
        let a = run(&[b"junk", &good]);
        assert!(!a.images[0].ok && a.images[0].error.is_some() && a.images[1].ok);
        assert_eq!((a.clusters[0].image_index, a.cohesion), (1, 1.0));
        assert!(analyze(&[b"junk", b""], 20, 0).is_err());
        assert!(analyze(&[], 20, 0).is_err());
        assert!(analyze(&[&good], 0, 0).is_err());
    }

    #[test]
    fn families() {
        for (hex, name) in [
            ("#d62828", "red"),
            ("#f77f00", "orange"),
            ("#ffd60a", "yellow"),
            ("#2a9d3a", "green"),
            ("#119da4", "teal"),
            ("#1d4ed8", "blue"),
            ("#7b2cbf", "purple"),
            ("#ff8fab", "pink"),
            ("#6f4518", "brown"),
            ("#9a9a98", "neutral"),
            ("#0b0b12", "neutral"),
        ] {
            assert_eq!(family(to_oklch(parse_hex(hex).unwrap())), name, "{hex}");
        }
    }
}
