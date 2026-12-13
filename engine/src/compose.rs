//! Turns a pool of analysed colours into finished palettes.
use crate::color::*;
use crate::harmony::{self, ACHROMATIC};
use crate::rng::Rng;

#[cfg_attr(feature = "python", derive(pyo3::IntoPyObject))]
#[derive(Clone, Debug, PartialEq)]
pub struct Swatch {
    pub hex: String,
    pub weight: f64,
    pub locked: bool,
}

/// The part of a cluster that composing needs.
#[cfg_attr(feature = "python", derive(pyo3::FromPyObject))]
#[cfg_attr(feature = "python", pyo3(from_item_all))]
#[derive(Clone, Debug)]
pub struct PoolColor {
    pub hex: String,
    pub weight: f64,
    pub salience: f64,
}

#[derive(Clone, Copy, Debug, PartialEq)]
pub enum Interpretation {
    True,
    Spark,
    Undertone,
    Chiaroscuro,
    Composed,
}
use Interpretation::*;

impl std::str::FromStr for Interpretation {
    type Err = String;
    fn from_str(s: &str) -> Result<Self, String> {
        Ok(match s {
            "true" => True,
            "spark" => Spark,
            "undertone" => Undertone,
            "chiaroscuro" => Chiaroscuro,
            "composed" => Composed,
            _ => return Err(format!("unknown interpretation '{s}'")),
        })
    }
}

#[derive(Clone, Copy, Debug)]
struct Tone {
    rgb: Rgb,
    lch: V3,
    weight: f64,
    salience: f64,
    /// Seeded preference; 1 for the canonical answer.
    luck: f64,
    /// How prominent the interpretation wants this colour relative to its area.
    emphasis: f64,
}

impl Tone {
    fn new(rgb: Rgb, weight: f64, salience: f64) -> Self {
        Tone {
            rgb,
            lch: to_oklch(rgb),
            weight,
            salience,
            luck: 1.0,
            emphasis: 1.0,
        }
    }
}

/// Below this CIEDE2000 gap two swatches look like one, so the pool counts as exhausted.
const TOO_CLOSE: f64 = 5.0;

pub fn compose(
    pool: &[PoolColor],
    count: usize,
    interpretation: Interpretation,
    fidelity: f64,
    seed: u64,
    locked: &[(usize, Rgb)],
) -> Result<Vec<Swatch>, String> {
    if !(2..=12).contains(&count) {
        return Err("count must be between 2 and 12".into());
    }
    if !(0.0..=1.0).contains(&fidelity) {
        return Err("fidelity must be between 0 and 1".into());
    }
    for (n, (i, _)) in locked.iter().enumerate() {
        if *i >= count {
            return Err(format!("locked index {i} is outside a palette of {count}"));
        }
        if locked[..n].iter().any(|(j, _)| i == j) {
            return Err(format!("index {i} is locked twice"));
        }
    }
    let mut tones: Vec<Tone> = vec![];
    for p in pool {
        let ok = |v: f64| v.is_finite() && v >= 0.0;
        if !ok(p.weight) || !ok(p.salience) {
            return Err("cluster weights and salience must be finite and not negative".into());
        }
        let rgb = parse_hex(&p.hex)?;
        match tones.iter_mut().find(|t| t.rgb == rgb) {
            Some(t) => t.weight += p.weight,
            None => tones.push(Tone::new(rgb, p.weight, p.salience)),
        }
    }
    let held: Vec<Tone> = locked
        .iter()
        .map(|&(_, rgb)| {
            let known = tones.iter().find(|t| t.rgb == rgb).copied();
            known.unwrap_or_else(|| {
                let n = tones.len().max(1) as f64;
                let mean = tones.iter().map(|t| t.weight).sum::<f64>() / n;
                Tone::new(rgb, mean, 0.5)
            })
        })
        .collect();
    let free = count - held.len();
    if tones.is_empty() && held.is_empty() {
        return Err("there are no colours to compose from".into());
    }

    let canonical = select(&tones, &held, free, interpretation);
    let mut picks = canonical.clone();
    if seed != 0 {
        // Reroll until the alternative is clearly a different palette, keeping the furthest one found.
        let mut rng = Rng::new(seed);
        let mut best = 0;
        for _ in 0..12 {
            for t in &mut tones {
                t.luck = (3.0 * (rng.f64() - 0.5)).exp();
            }
            let next = select(&tones, &held, free, interpretation);
            let fresh = |t: &&Tone| canonical.iter().all(|c| c.rgb != t.rgb);
            let changed = next.iter().filter(fresh).count();
            if changed > best {
                (best, picks) = (changed, next);
            }
            if best * 2 >= free {
                break;
            }
        }
    }
    harmonise(&mut picks, &held, interpretation, fidelity);
    fill_gaps(&mut picks, &held, &tones, free, seed);

    picks.sort_by(|a, b| a.lch[0].total_cmp(&b.lch[0]));
    let mut slots: Vec<Option<(Tone, bool)>> = vec![None; count];
    for ((i, _), t) in locked.iter().zip(&held) {
        slots[*i] = Some((*t, true));
    }
    let mut picks = picks.into_iter();
    let palette: Vec<(Tone, bool)> = slots
        .into_iter()
        .filter_map(|s| s.or_else(|| picks.next().map(|t| (t, false))))
        .collect();

    // Damped areas: true proportions would leave accents invisible.
    let power = match interpretation {
        True => 0.6,
        Chiaroscuro => 0.25,
        _ => 0.4,
    };
    let raw = |t: &Tone| t.emphasis * t.weight.powf(power);
    let top = palette.iter().map(|(t, _)| raw(t)).fold(0.0, f64::max);
    let share = |t: &Tone| {
        if top > 0.0 {
            raw(t).max(0.12 * top)
        } else {
            1.0
        }
    };
    let total: f64 = palette.iter().map(|(t, _)| share(t)).sum();
    Ok(palette
        .iter()
        .map(|(t, locked)| Swatch {
            hex: to_hex(t.rgb),
            weight: share(t) / total,
            locked: *locked,
        })
        .collect())
}

/// Distance to the closest colour already in the palette.
fn gap(c: Rgb, chosen: &[Tone]) -> f64 {
    chosen
        .iter()
        .map(|t| delta_e(t.rgb, c))
        .fold(f64::MAX, f64::min)
}

/// Greedy maximal-marginal-relevance: adds up to `n` tones by appeal x distinctness. The minimum gap starts at
/// `floor` and relaxes only when nothing else qualifies; `reach` is the gap beyond which more distance adds nothing.
fn add(
    out: &mut Vec<Tone>,
    tones: &[Tone],
    n: usize,
    (mut floor, reach): (f64, f64),
    emphasis: f64,
    appeal: impl Fn(&Tone) -> f64,
) {
    let goal = out.len() + n;
    while out.len() < goal {
        let best = tones
            .iter()
            .map(|t| (t, gap(t.rgb, out)))
            .filter(|(_, g)| *g >= floor)
            // The tiny constant keeps ranking meaningful where a bell curve has underflowed.
            .map(|(t, g)| (t, (appeal(t) + 1e-12) * t.luck * (g.min(reach) / reach)))
            .max_by(|a, b| a.1.total_cmp(&b.1));
        match best {
            Some((t, _)) => out.push(Tone { emphasis, ..*t }),
            None if floor <= TOO_CLOSE => return,
            None => floor = (floor * 0.8).max(TOO_CLOSE),
        }
    }
}

/// Greedy coverage: each pick is the colour that best explains what the palette so far leaves unexplained, so a
/// varied half of the picture earns several swatches and a uniform half earns one.
fn cover(out: &mut Vec<Tone>, tones: &[Tone], n: usize) {
    const FAR: f64 = 20.0;
    for _ in 0..n {
        let open: Vec<(f64, &Tone)> = tones
            .iter()
            .map(|t| (gap(t.rgb, out).min(FAR), t))
            .collect();
        let gain = |c: &Tone| {
            open.iter()
                .map(|(d, t)| t.weight.powf(0.8) * (d - delta_e(c.rgb, t.rgb)).max(0.0))
                .sum::<f64>()
                * (0.5 + c.salience)
                * (0.5 + 0.5 * character(c))
        };
        let before = out.len();
        add(out, tones, 1, (10.0, 16.0), 1.0, gain);
        if out.len() == before {
            return;
        }
    }
}

/// Low only for mid-lightness greys: they explain a lot of area on average while describing none of it.
fn character(t: &Tone) -> f64 {
    let [l, c, _] = t.lch;
    (c / 0.045).max((l - 0.55).abs() / 0.35).min(1.0)
}

fn bell(v: f64, centre: f64, width: f64) -> f64 {
    (-((v - centre) / width).powi(2)).exp()
}

fn hues<'a>(tones: impl Iterator<Item = &'a Tone>) -> Vec<(f64, f64)> {
    tones
        .filter(|t| t.lch[1] >= ACHROMATIC)
        .map(|t| (t.lch[2], t.weight.max(1e-6).sqrt() * t.lch[1].min(0.15)))
        .collect()
}

/// Picks up to `free` tones that complement `held`. Returns only the new ones.
fn select(tones: &[Tone], held: &[Tone], free: usize, interpretation: Interpretation) -> Vec<Tone> {
    let mut out = held.to_vec();
    let total = held.len() + free;
    match interpretation {
        True => cover(&mut out, tones, free),
        Spark => {
            let has = |f: fn(f64) -> bool| held.iter().any(|t| f(t.lch[0]));
            let mut grounds = vec![];
            if !has(|l| l < 0.38) {
                grounds.push(0.2);
            }
            if !has(|l| l > 0.85) {
                grounds.push(0.95);
            }
            grounds.truncate(free / 2);
            add(
                &mut out,
                tones,
                free - grounds.len(),
                (14.0, 45.0),
                1.0,
                |t| t.salience.powi(2) * (t.lch[1] + 0.01).powf(1.2),
            );
            for l in grounds {
                add(&mut out, tones, 1, (10.0, 20.0), 1.3, |t| {
                    bell(t.lch[0], l, 0.18) * (t.weight + 0.02).powf(0.2)
                });
            }
        }
        Undertone => {
            let quiet = if total > 2 {
                free.saturating_sub(1)
            } else {
                free
            };
            add(&mut out, tones, quiet, (7.0, 14.0), 1.0, |t| {
                bell(t.lch[1], 0.0, 0.05)
                    * bell(t.lch[0], 0.68, 0.35)
                    * (t.weight + 0.01).powf(0.35)
            });
            add(&mut out, tones, free - quiet, (10.0, 30.0), 0.6, |t| {
                bell(t.lch[1], 0.095, 0.035) * (0.2 + t.salience)
            });
        }
        Chiaroscuro => {
            let l = |t: &Tone| t.lch[0];
            let all = || tones.iter().chain(held).map(l);
            let (lo, hi) = (all().fold(1.0, f64::min), all().fold(0.0, f64::max));
            let step = (hi - lo).max(0.01) / (total - 1) as f64;
            let mut rungs: Vec<f64> = (0..total).map(|i| lo + step * i as f64).collect();
            for t in held {
                rungs.sort_by(|a, b| (a - l(t)).abs().total_cmp(&(b - l(t)).abs()));
                rungs.remove(0);
            }
            // Extremes first: they carry the drama.
            let mid = (lo + hi) / 2.0;
            rungs.sort_by(|a, b| (b - mid).abs().total_cmp(&(a - mid).abs()));
            for rung in rungs {
                add(&mut out, tones, 1, (8.0, 12.0), 1.0, |t| {
                    bell(l(t), rung, 0.35 * step) * (0.4 + t.salience)
                });
            }
        }
        Composed => {
            let fits = harmony::fit(&hues(tones.iter().chain(held)));
            let mut templates: Vec<Vec<f64>> = fits.into_iter().map(|f| f.anchors).collect();
            if templates.is_empty() {
                templates.push(vec![]);
            }
            // Build a palette on every template and keep the one that ends up most harmonious and faithful. Luck may
            // favour another template, so alternatives differ in idea and not only in picks.
            let mut best = f64::MIN;
            for (i, anchors) in templates.iter().enumerate() {
                let mut trial = held.to_vec();
                add(&mut trial, tones, free, (13.0, 40.0), 1.0, |t| {
                    let home = if t.lch[1] < ACHROMATIC || anchors.is_empty() {
                        0.5
                    } else {
                        let to = harmony::pull(t.lch[2], anchors, 1.0);
                        0.05 + bell(hue_delta(t.lch[2], to), 0.0, 20.0)
                    };
                    t.weight.powf(0.2) * (0.3 + t.salience) * home
                });
                let luck = tones.get(i).map_or(1.0, |t| t.luck.powf(0.3));
                let own = harmony::fit(&hues(trial.iter()));
                // Harmony bought by dropping the picture's signature colours is worth nothing.
                let kept: f64 = tones
                    .iter()
                    .map(|t| {
                        let missed = gap(t.rgb, &trial).min(25.0) / 25.0;
                        t.weight.sqrt() * t.salience.powi(2) * (1.0 - missed)
                    })
                    .sum();
                let score = own.first().map_or(1.0, |f| f.score).sqrt() * kept.powi(2) * luck;
                if score > best {
                    (best, out) = (score, trial);
                }
            }
        }
    }
    out.split_off(held.len())
}

/// Rotates hues towards the template that already fits best. Lightness and chroma stay.
fn harmonise(picks: &mut [Tone], held: &[Tone], interpretation: Interpretation, fidelity: f64) {
    let least = if interpretation == Composed { 0.7 } else { 0.0 };
    let strength = least + (0.95 - least) * (1.0 - fidelity);
    if strength <= 0.0 {
        return;
    }
    // Faithful palettes may be tuned but never repainted: the picture has to stay recognisable.
    let reach = 10.0 + 170.0 * (1.0 - fidelity);
    // Locked colours cannot move, so they count three times when choosing the template.
    let all = picks.iter().chain(held).chain(held).chain(held);
    let Some(best) = harmony::fit(&hues(all)).into_iter().next() else {
        return;
    };
    for i in 0..picks.len() {
        let [l, c, h] = picks[i].lch;
        if c < 0.01 {
            continue;
        }
        let mut s = strength;
        while s > 0.05 {
            let turn = hue_delta(h, harmony::pull(h, &best.anchors, s)).clamp(-reach, reach);
            let rgb = from_oklch([l, c, wrap(h + turn)]);
            let others = picks.iter().enumerate().filter(|(j, _)| *j != i);
            let nearest = others
                .map(|(_, t)| t)
                .chain(held)
                .map(|t| delta_e(t.rgb, rgb))
                .fold(f64::MAX, f64::min);
            // Two hues landing on one anchor must not collapse into one swatch.
            if nearest >= TOO_CLOSE + 2.0 {
                picks[i].rgb = rgb;
                picks[i].lch = to_oklch(rgb);
                break;
            }
            s *= 0.6;
        }
    }
}

/// Only reached when the pool has fewer distinct colours than requested: tints and shades of its own hues.
fn fill_gaps(picks: &mut Vec<Tone>, held: &[Tone], tones: &[Tone], free: usize, seed: u64) {
    let mut rng = Rng::new(seed ^ 0x7469_6e74);
    while picks.len() < free {
        let chosen: Vec<Tone> = held.iter().chain(picks.iter()).copied().collect();
        let parents = if tones.is_empty() { held } else { tones };
        let mut best: Option<(f64, Tone)> = None;
        for parent in parents {
            let [pl, pc, ph] = parent.lch;
            for step in 0..28 {
                let l = 0.14 + step as f64 * 0.03;
                // Tints and shades lose chroma towards the ends, as pigments do.
                let c = pc * (1.0 - 0.9 * (l - pl).abs()).max(0.25);
                let rgb = from_oklch([l, c, ph]);
                let luck = if seed == 0 { 0.0 } else { 0.3 * rng.f64() };
                let score = gap(rgb, &chosen).min(14.0) * (1.0 + luck) - 4.0 * (l - pl).abs();
                if best.is_none_or(|b| score > b.0) {
                    let weight = parent.weight * 0.3;
                    best = Some((score, Tone::new(rgb, weight, parent.salience)));
                }
            }
        }
        picks.extend(best.map(|b| b.1));
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    const ALL: [Interpretation; 5] = [True, Spark, Undertone, Chiaroscuro, Composed];

    /// A harbour at dusk: large greys and blues, warm stone, a few small vivid accents.
    fn harbour() -> Vec<PoolColor> {
        [
            ("#5d6d7a", 0.2, 0.15),
            ("#8c9aa3", 0.15, 0.15),
            ("#2b3640", 0.12, 0.3),
            ("#c7c9c4", 0.1, 0.25),
            ("#11171c", 0.06, 0.4),
            ("#b59b7c", 0.07, 0.3),
            ("#7d5f48", 0.05, 0.35),
            ("#eee8da", 0.05, 0.45),
            ("#2f5f86", 0.05, 0.45),
            ("#4f6b4a", 0.04, 0.4),
            ("#d98c3f", 0.03, 0.7),
            ("#c2331f", 0.01, 0.9),
            ("#e8c33c", 0.01, 0.85),
            ("#7fb5b0", 0.03, 0.45),
            ("#6b3350", 0.03, 0.5),
        ]
        .map(|(hex, weight, salience)| PoolColor {
            hex: hex.into(),
            weight,
            salience,
        })
        .to_vec()
    }
    fn solid(hexes: &[&str]) -> Vec<PoolColor> {
        let weight = 1.0 / hexes.len() as f64;
        let tone = |h: &&str| PoolColor {
            hex: h.to_string(),
            weight,
            salience: 0.3,
        };
        hexes.iter().map(tone).collect()
    }
    fn hexes(p: &[Swatch]) -> Vec<String> {
        p.iter().map(|s| s.hex.clone()).collect()
    }
    fn min_gap(p: &[Swatch]) -> f64 {
        let c: Vec<Rgb> = p.iter().map(|s| parse_hex(&s.hex).unwrap()).collect();
        (0..c.len())
            .flat_map(|i| (i + 1..c.len()).map(move |j| (i, j)))
            .map(|(i, j)| delta_e(c[i], c[j]))
            .fold(f64::MAX, f64::min)
    }
    fn mean_chroma(p: &[Swatch]) -> f64 {
        let c = |s: &Swatch| to_oklch(parse_hex(&s.hex).unwrap())[1];
        p.iter().map(c).sum::<f64>() / p.len() as f64
    }

    #[test]
    fn always_complete_distinct_and_normalised() {
        let pools = [
            harbour(),
            solid(&["#000000"]),
            solid(&["#ffffff", "#fefefe"]),
            solid(&["#ff0000", "#00ff00", "#0000ff"]),
        ];
        for pool in &pools {
            for take in ALL {
                for count in 2..=12 {
                    for (seed, fidelity) in [(0, 1.0), (0, 0.0), (7, 0.5)] {
                        let p = compose(pool, count, take, fidelity, seed, &[]).unwrap();
                        assert_eq!(p.len(), count);
                        assert!((p.iter().map(|s| s.weight).sum::<f64>() - 1.0).abs() < 1e-9);
                        assert!(p.iter().all(|s| s.weight > 0.0 && !s.locked));
                        let g = min_gap(&p);
                        assert!(g > 3.0, "{take:?} {count} {seed} {fidelity} {g} {p:?}");
                        let again = compose(pool, count, take, fidelity, seed, &[]).unwrap();
                        assert_eq!(p, again);
                    }
                }
            }
        }
    }

    #[test]
    fn takes_differ_and_keep_their_character() {
        let pool = harbour();
        let take = |i| compose(&pool, 6, i, 1.0, 0, &[]).unwrap();
        let takes = ALL.map(take);
        for i in 0..5 {
            for j in i + 1..5 {
                let (a, b) = (hexes(&takes[i]), hexes(&takes[j]));
                let common = a.iter().filter(|h| b.contains(h)).count();
                assert!(common <= 4, "{:?} {:?} {a:?} {b:?}", ALL[i], ALL[j]);
            }
        }
        let [truth, spark, undertone, chiaroscuro, _] = &takes;
        let slate = |h: &String| h == "#5d6d7a" || h == "#8c9aa3";
        assert!(hexes(truth).iter().any(slate), "{truth:?}");
        for vivid in ["#c2331f", "#e8c33c", "#d98c3f"] {
            assert!(hexes(spark).contains(&vivid.into()), "{spark:?}");
        }
        assert!(mean_chroma(spark) > 1.5 * mean_chroma(truth));
        assert!(mean_chroma(undertone) < 0.6 * mean_chroma(spark));
        let l = |s: &Swatch| to_oklab(parse_hex(&s.hex).unwrap())[0];
        let steps: Vec<f64> = chiaroscuro
            .windows(2)
            .map(|w| l(&w[1]) - l(&w[0]))
            .collect();
        assert!(steps.iter().all(|s| *s > 0.08), "{steps:?}");
        assert!(hexes(chiaroscuro).contains(&"#11171c".into()));
        assert!(hexes(chiaroscuro).contains(&"#eee8da".into()));
    }

    #[test]
    fn composed_is_more_harmonic_and_fidelity_controls_the_rest() {
        let pool = harbour();
        let score = |i, f| {
            let p = compose(&pool, 6, i, f, 0, &[]).unwrap();
            let c: Vec<Rgb> = p.iter().map(|s| parse_hex(&s.hex).unwrap()).collect();
            crate::palette::analyze(&c, None).unwrap().harmony.score
        };
        assert!(score(Composed, 1.0) > score(True, 1.0));
        assert!(score(True, 0.0) > score(True, 1.0));
        let pool_hexes: Vec<String> = pool.iter().map(|p| p.hex.clone()).collect();
        for take in [True, Spark, Undertone, Chiaroscuro] {
            for seed in 0..5 {
                let p = compose(&pool, 6, take, 1.0, seed, &[]).unwrap();
                assert!(hexes(&p).iter().all(|h| pool_hexes.contains(h)));
            }
        }
    }

    #[test]
    fn seeds_give_visibly_different_alternatives() {
        let pool = harbour();
        for take in ALL {
            let base = hexes(&compose(&pool, 5, take, 1.0, 0, &[]).unwrap());
            for seed in 1..8 {
                let alt = hexes(&compose(&pool, 5, take, 1.0, seed, &[]).unwrap());
                let fresh = alt.iter().filter(|h| !base.contains(h)).count();
                assert!(fresh >= 2, "{take:?} {seed} {base:?} {alt:?}");
            }
        }
    }

    #[test]
    fn locks_are_verbatim_in_place() {
        let locks = [(1, [255, 0, 170]), (3, [0x5d, 0x6d, 0x7a])];
        for take in ALL {
            for fidelity in [0.0, 1.0] {
                let p = compose(&harbour(), 5, take, fidelity, 3, &locks).unwrap();
                assert_eq!((&p[1].hex[..], p[1].locked), ("#ff00aa", true));
                assert_eq!((&p[3].hex[..], p[3].locked), ("#5d6d7a", true));
                assert_eq!(p.iter().filter(|s| s.locked).count(), 2);
                assert!(min_gap(&p) >= TOO_CLOSE, "{take:?} {p:?}");
            }
        }
        let all = [(0, [1, 2, 3]), (1, [1, 2, 3])];
        assert_eq!(compose(&harbour(), 2, True, 1.0, 0, &all).unwrap().len(), 2);
        assert_eq!(compose(&[], 4, True, 1.0, 0, &all).unwrap().len(), 4);
    }

    #[test]
    fn invalid_input() {
        let pool = harbour();
        let run = |count, fidelity, locks: &[(usize, Rgb)]| {
            compose(&pool, count, True, fidelity, 0, locks).is_err()
        };
        assert!(run(1, 1.0, &[]) && run(13, 1.0, &[]));
        assert!(run(5, f64::NAN, &[]) && run(5, 1.1, &[]));
        assert!(run(5, 1.0, &[(5, [0; 3])]) && run(5, 1.0, &[(1, [0; 3]), (1, [9; 3])]));
        assert!(compose(&[], 5, True, 1.0, 0, &[]).is_err());
        assert!(compose(&solid(&["red"]), 5, True, 1.0, 0, &[]).is_err());
    }
}
