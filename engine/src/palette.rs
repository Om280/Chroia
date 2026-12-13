//! Palette diagnostics and comparison.
use crate::color::*;
use crate::harmony::{self, ACHROMATIC};
use std::collections::HashMap;

#[cfg_attr(feature = "python", derive(pyo3::IntoPyObject))]
#[derive(Clone, Debug)]
pub struct ColorInfo {
    pub hex: String,
    pub rgb: (u8, u8, u8),
    pub hsl: (f64, f64, f64),
    pub oklch: (f64, f64, f64),
    pub temperature: f64,
}

#[cfg_attr(feature = "python", derive(pyo3::IntoPyObject))]
#[derive(Clone, Debug)]
pub struct HarmonyFit {
    pub scheme: String,
    pub score: f64,
    pub deviation: f64,
    pub anchors: Vec<f64>,
}

#[cfg_attr(feature = "python", derive(pyo3::IntoPyObject))]
#[derive(Clone, Debug)]
pub struct Pair {
    pub a: usize,
    pub b: usize,
    pub contrast: f64,
    pub delta_e: f64,
}

#[cfg_attr(feature = "python", derive(pyo3::IntoPyObject))]
#[derive(Clone, Debug)]
pub struct PaletteReport {
    pub colors: Vec<ColorInfo>,
    pub pairs: Vec<Pair>,
    pub harmony: HarmonyFit,
    pub temperature: f64,
    pub lightness_range: f64,
    pub mean_chroma: f64,
    pub balance: f64,
    pub balance_parts: HashMap<&'static str, f64>,
}

#[cfg_attr(feature = "python", derive(pyo3::IntoPyObject))]
#[derive(Clone, Debug)]
pub struct Shared {
    pub a: usize,
    pub b: usize,
    pub delta_e: f64,
}

#[cfg_attr(feature = "python", derive(pyo3::IntoPyObject))]
#[derive(Clone, Debug)]
pub struct Comparison {
    pub similarity: f64,
    pub distance: f64,
    pub shared: Vec<Shared>,
    pub only_a: Vec<usize>,
    pub only_b: Vec<usize>,
}

pub fn color_info(c: Rgb) -> ColorInfo {
    let (h, o) = (to_hsl(c), to_oklch(c));
    ColorInfo {
        hex: to_hex(c),
        rgb: c.into(),
        hsl: h.into(),
        oklch: o.into(),
        temperature: temperature(o),
    }
}

/// Weights scaled to sum to 1. All-zero weights count as equal.
pub fn normalise(weights: &[f64], n: usize) -> Result<Vec<f64>, String> {
    if weights.len() != n {
        return Err(format!("got {} weights for {n} colours", weights.len()));
    }
    if weights.iter().any(|w| !w.is_finite() || *w < 0.0) {
        return Err("weights must be finite and not negative".into());
    }
    let sum: f64 = weights.iter().sum();
    Ok(if sum > 0.0 && sum.is_finite() {
        weights.iter().map(|w| w / sum).collect()
    } else {
        vec![1.0 / n as f64; n]
    })
}

pub fn analyze(colors: &[Rgb], weights: Option<&[f64]>) -> Result<PaletteReport, String> {
    let n = colors.len();
    if n == 0 {
        return Err("a palette needs at least one colour".into());
    }
    let w = normalise(weights.unwrap_or(&vec![1.0; n]), n)?;
    let lch: Vec<V3> = colors.iter().map(|&c| to_oklch(c)).collect();
    let mut pairs = vec![];
    for a in 0..n {
        for b in a + 1..n {
            pairs.push(Pair {
                a,
                b,
                contrast: contrast(colors[a], colors[b]),
                delta_e: delta_e(colors[a], colors[b]),
            });
        }
    }
    let hues: Vec<(f64, f64)> = lch
        .iter()
        .zip(&w)
        .filter(|(c, _)| c[1] >= ACHROMATIC)
        // Damped weights: a small vivid accent shapes the harmony more than its area suggests.
        .map(|(c, w)| (c[2], w.sqrt() * c[1].min(0.15)))
        .collect();
    let harmony = match harmony::fit(&hues).into_iter().next() {
        Some(f) => HarmonyFit {
            scheme: f.scheme.name().into(),
            score: f.score,
            deviation: f.deviation,
            anchors: f.anchors,
        },
        None => HarmonyFit {
            scheme: "neutral".into(),
            score: 1.0,
            deviation: 0.0,
            anchors: vec![],
        },
    };

    let mut ls: Vec<f64> = lch.iter().map(|c| c[0]).collect();
    ls.sort_by(f64::total_cmp);
    let lightness_range = ls[n - 1] - ls[0];
    let widest_gap = ls.windows(2).map(|p| p[1] - p[0]).fold(0.0, f64::max);
    // Even steps: the widest gap would be range / (n - 1) on a perfect ladder.
    let evenness = if lightness_range > 0.0 && n > 2 {
        1.0 - (widest_gap / lightness_range - 1.0 / (n - 1) as f64)
    } else {
        1.0
    };
    let spread = (lightness_range / 0.6).min(1.0) * evenness;
    let mean_chroma: f64 = lch.iter().zip(&w).map(|(c, w)| c[1] * w).sum();
    // Vivid colours need quieter ones around them.
    let loud: f64 = lch
        .iter()
        .zip(&w)
        .map(|(c, w)| w * ((c[1] - 0.1) / 0.12).clamp(0.0, 1.0))
        .sum();
    let control = 1.0 - ((loud - 0.35) / 0.65).max(0.0) * 0.9;
    let nearest = |i: usize| {
        pairs
            .iter()
            .filter(|p| p.a == i || p.b == i)
            .map(|p| p.delta_e)
            .fold(f64::MAX, f64::min)
    };
    let distinct = (0..n).map(|i| (nearest(i) / 12.0).min(1.0)).sum::<f64>() / n as f64;
    Ok(PaletteReport {
        colors: colors.iter().map(|&c| color_info(c)).collect(),
        temperature: mean_temperature(lch.iter().copied().zip(w.iter().copied())),
        lightness_range,
        mean_chroma,
        balance: 0.3 * spread + 0.3 * harmony.score + 0.2 * control + 0.2 * distinct,
        balance_parts: HashMap::from([
            ("lightness_spread", spread),
            ("hue_unity", harmony.score),
            ("chroma_control", control),
            ("distinctness", distinct),
        ]),
        harmony,
        pairs,
    })
}

/// Exact optimal transport between two distributions of equal mass, by successive cheapest augmenting paths.
#[allow(clippy::needless_range_loop)] // the i/j matrix notation is the algorithm
pub fn transport(cost: impl Fn(usize, usize) -> f64, a: &[f64], b: &[f64]) -> f64 {
    const EPS: f64 = 1e-9;
    let (n, m) = (a.len(), b.len());
    let (mut supply, mut demand) = (a.to_vec(), b.to_vec());
    let mut flow = vec![vec![0.0; m]; n];
    loop {
        // Bellman-Ford over the residual graph, starting at every source with mass left.
        let mut ds: Vec<f64> = supply
            .iter()
            .map(|&s| if s > EPS { 0.0 } else { f64::INFINITY })
            .collect();
        let mut dt = vec![f64::INFINITY; m];
        let (mut from_s, mut from_t) = (vec![None; n], vec![0; m]);
        for _ in 0..n + m {
            let mut changed = false;
            for i in 0..n {
                for j in 0..m {
                    if ds[i] + cost(i, j) < dt[j] - 1e-12 {
                        (dt[j], from_t[j], changed) = (ds[i] + cost(i, j), i, true);
                    }
                }
            }
            for i in 0..n {
                for j in 0..m {
                    if flow[i][j] > EPS && dt[j] - cost(i, j) < ds[i] - 1e-12 {
                        (ds[i], from_s[i], changed) = (dt[j] - cost(i, j), Some(j), true);
                    }
                }
            }
            if !changed {
                break;
            }
        }
        let end = (0..m)
            .filter(|&j| demand[j] > EPS && dt[j].is_finite())
            .min_by(|&x, &y| dt[x].total_cmp(&dt[y]));
        let Some(end) = end else { break };
        let mut path = vec![];
        let (mut j, mut amount) = (end, demand[end]);
        let start = loop {
            let i = from_t[j];
            path.push((i, j, 1.0));
            let Some(back) = from_s[i] else { break i };
            amount = amount.min(flow[i][back]);
            path.push((i, back, -1.0));
            j = back;
        };
        amount = amount.min(supply[start]);
        for (i, j, sign) in path {
            flow[i][j] += sign * amount;
        }
        supply[start] -= amount;
        demand[end] -= amount;
    }
    (0..n)
        .flat_map(|i| (0..m).map(move |j| (i, j)))
        .map(|(i, j)| flow[i][j] * cost(i, j))
        .sum()
}

/// OKLab transport distance to 0..1: 0.02 is nearly the same, 0.15 a cousin, 0.5 an opposite.
pub fn similarity(distance: f64) -> f64 {
    (-(distance.max(0.0) / 0.18).powf(1.3)).exp()
}

pub fn compare(a: &[Rgb], aw: &[f64], b: &[Rgb], bw: &[f64]) -> Result<Comparison, String> {
    if a.is_empty() || b.is_empty() {
        return Err("both palettes need at least one colour".into());
    }
    let (aw, bw) = (normalise(aw, a.len())?, normalise(bw, b.len())?);
    let lab = |p: &[Rgb]| p.iter().map(|&c| to_oklab(c)).collect::<Vec<V3>>();
    let (la, lb) = (lab(a), lab(b));
    let distance = transport(|i, j| dist(la[i], lb[j]), &aw, &bw);
    let nearest = |c: Rgb, others: &[Rgb]| {
        (0..others.len())
            .map(|j| (j, delta_e(c, others[j])))
            .min_by(|x, y| x.1.total_cmp(&y.1))
            .unwrap_or((0, f64::MAX))
    };
    let to_b: Vec<_> = a.iter().map(|&c| nearest(c, b)).collect();
    let to_a: Vec<_> = b.iter().map(|&c| nearest(c, a)).collect();
    const CLOSE: f64 = 10.0;
    let far = |v: &[(usize, f64)]| (0..v.len()).filter(|&i| v[i].1 >= CLOSE).collect();
    Ok(Comparison {
        similarity: similarity(distance),
        distance,
        shared: to_b
            .iter()
            .enumerate()
            .filter(|&(i, &(j, d))| d < CLOSE && to_a[j].0 == i)
            .map(|(a, &(b, delta_e))| Shared { a, b, delta_e })
            .collect(),
        only_a: far(&to_b),
        only_b: far(&to_a),
    })
}

#[cfg(test)]
mod tests {
    use super::*;

    fn pal(h: &[&str]) -> Vec<Rgb> {
        h.iter().map(|h| parse_hex(h).unwrap()).collect()
    }

    #[test]
    fn report_shape_and_neutral() {
        let r = analyze(&pal(&["#111111", "#888888", "#eeeeee"]), None).unwrap();
        assert_eq!((r.colors.len(), r.pairs.len()), (3, 3));
        assert_eq!(r.harmony.scheme, "neutral");
        assert_eq!(r.temperature, 0.0);
        let one = analyze(&pal(&["#ff0000"]), Some(&[0.0])).unwrap();
        assert!(one.balance.is_finite() && one.pairs.is_empty());
        assert!(analyze(&[], None).is_err());
        assert!(analyze(&pal(&["#111111"]), Some(&[f64::NAN])).is_err());
        assert!(analyze(&pal(&["#111111"]), Some(&[0.5, 0.5])).is_err());
    }

    #[test]
    fn balance_prefers_designed_palettes() {
        let score = |h: &[&str]| analyze(&pal(h), None).unwrap().balance;
        let good = score(&["#22303c", "#4f6d7a", "#c97b4a", "#d9c7a8", "#f4efe6"]);
        let clash = score(&["#ff0000", "#00ff00", "#ff00ff", "#0000ff", "#ffff00"]);
        let mush = score(&["#808080", "#828080", "#80837f", "#7f7f84", "#858585"]);
        assert!(good > 0.75, "{good}");
        assert!(
            good > clash + 0.25 && good > mush + 0.15,
            "{good} {clash} {mush}"
        );
    }

    #[test]
    fn transport_is_exact() {
        let cost = |i: usize, j: usize| (i as f64 - j as f64).abs();
        assert!((transport(cost, &[1.0, 0.0, 0.0], &[0.0, 0.0, 1.0]) - 2.0).abs() < 1e-9);
        assert!((transport(cost, &[0.5, 0.5, 0.0], &[0.0, 0.5, 0.5]) - 1.0).abs() < 1e-9);
        // In one dimension the answer is the area between the cumulative distributions.
        let mut rng = crate::rng::Rng::new(1);
        for _ in 0..50 {
            let mut draw = || normalise(&[0; 9].map(|_| rng.f64()), 9).unwrap();
            let (a, b) = (draw(), draw());
            let (mut cum, mut want) = (0.0f64, 0.0);
            for i in 0..9 {
                cum += a[i] - b[i];
                want += cum.abs();
            }
            assert!((transport(cost, &a, &b) - want).abs() < 1e-6);
        }
    }

    #[test]
    fn comparison() {
        let a = pal(&["#c0392b", "#f5e6ca", "#2c3e50"]);
        let same = compare(&a, &[5.0, 3.0, 2.0], &a, &[0.5, 0.3, 0.2]).unwrap();
        assert!(same.similarity > 0.999_999 && same.shared.len() == 3);
        let mut b = a.clone();
        b.swap(0, 2);
        b.push([0, 220, 90]);
        let c = compare(&a, &[1.0; 3], &b, &[1.0; 4]).unwrap();
        assert_eq!((c.shared[0].a, c.shared[0].b), (0, 2));
        assert_eq!((c.only_a.len(), c.only_b), (0, vec![3]));
        let (dark, light) = (pal(&["#000000", "#0a0a30"]), pal(&["#ffffff", "#fff6d0"]));
        let far = compare(&dark, &[1.0; 2], &light, &[1.0; 2]).unwrap();
        assert!(far.similarity < 0.02 && far.shared.is_empty());
        assert!(compare(&a, &[1.0], &b, &[1.0; 4]).is_err());
        assert!(compare(&[], &[], &b, &[1.0; 4]).is_err());
    }
}
