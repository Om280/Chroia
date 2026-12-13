//! Hue templates: fitting existing colours to them and generating palettes from them.
use crate::color::*;
use crate::rng::Rng;
use Scheme::*;

#[derive(Clone, Copy, Debug, PartialEq)]
pub enum Scheme {
    Monochromatic,
    Analogous,
    Complementary,
    Split,
    Triadic,
    Tetradic,
}

const ALL: [Scheme; 6] = [
    Monochromatic,
    Analogous,
    Complementary,
    Split,
    Triadic,
    Tetradic,
];

/// Below this OKLCH chroma a colour reads as neutral and its hue is ignored.
pub const ACHROMATIC: f64 = 0.03;

impl Scheme {
    pub fn name(self) -> &'static str {
        match self {
            Monochromatic => "monochromatic",
            Analogous => "analogous",
            Complementary => "complementary",
            Split => "split",
            Triadic => "triadic",
            Tetradic => "tetradic",
        }
    }

    fn offsets(self) -> &'static [f64] {
        match self {
            Monochromatic => &[0.0],
            Analogous => &[0.0, 30.0, -30.0],
            Complementary => &[0.0, 180.0],
            Split => &[0.0, 150.0, 210.0],
            Triadic => &[0.0, 120.0, 240.0],
            Tetradic => &[0.0, 90.0, 180.0, 270.0],
        }
    }

    /// RMS deviation in degrees where the score falls to 1/e. Dense templates are easier to hit by luck.
    fn tolerance(self) -> f64 {
        match self {
            Monochromatic => 12.0,
            Analogous => 10.0,
            Complementary => 14.0,
            Split => 10.0,
            Triadic => 11.0,
            Tetradic => 7.0,
        }
    }
}

impl std::str::FromStr for Scheme {
    type Err = String;
    fn from_str(s: &str) -> Result<Self, String> {
        ALL.into_iter()
            .find(|x| x.name() == s)
            .ok_or_else(|| format!("unknown harmony scheme '{s}'"))
    }
}

#[derive(Clone, Debug)]
pub struct Fit {
    pub scheme: Scheme,
    pub score: f64,
    pub deviation: f64,
    pub anchors: Vec<f64>,
}

/// Best rotation of every template for (hue, weight) pairs, best template first. Empty when nothing has a hue.
pub fn fit(hues: &[(f64, f64)]) -> Vec<Fit> {
    let total: f64 = hues.iter().map(|h| h.1).sum();
    if total <= 0.0 {
        return vec![];
    }
    let mut fits: Vec<Fit> = ALL.into_iter().map(|s| fit_one(s, hues, total)).collect();
    fits.sort_by(|a, b| b.score.total_cmp(&a.score));
    fits
}

fn fit_one(scheme: Scheme, hues: &[(f64, f64)], total: f64) -> Fit {
    let offsets = scheme.offsets();
    // Any hue inside an analogous arc is at home there, not only its three anchors.
    let off = |h: f64, rot: f64| {
        if scheme == Analogous {
            (hue_delta(rot, h).abs() - 30.0).max(0.0)
        } else {
            offsets
                .iter()
                .map(|o| hue_delta(rot + o, h).abs())
                .fold(f64::MAX, f64::min)
        }
    };
    let mean = |f: &dyn Fn(f64) -> f64| hues.iter().map(|&(h, w)| w * f(h)).sum::<f64>() / total;
    let rms = |rot: f64| mean(&|h| off(h, rot).powi(2)).sqrt();
    let search = |from: f64, step: f64, n: usize| {
        (0..n)
            .map(|i| from + i as f64 * step)
            .min_by(|a, b| rms(*a).total_cmp(&rms(*b)))
            .unwrap_or(from)
    };
    let mut rot = search(0.0, 1.0, 360);
    rot = search(rot - 1.0, 0.05, 41);
    if scheme == Analogous {
        // Every rotation covering the hues is equally good, so centre the arc on them.
        let sin = mean(&|h| h.to_radians().sin());
        let centre = sin.atan2(mean(&|h| h.to_radians().cos())).to_degrees();
        if rms(centre) <= rms(rot) + 1e-9 {
            rot = centre;
        }
    }
    // A template only counts in full when its anchors are actually occupied.
    let coverage = if scheme == Analogous {
        let spread = mean(&|h| hue_delta(rot, h).powi(2)).sqrt();
        0.7 + 0.3 * (spread / 10.0).min(1.0)
    } else {
        let used = offsets
            .iter()
            .filter(|&&o| mean(&|h| (hue_delta(rot + o, h).abs() < 25.0) as u8 as f64) > 0.04);
        (used.count() as f64 / offsets.len() as f64).powf(0.7)
    };
    Fit {
        scheme,
        score: coverage * (-(rms(rot) / scheme.tolerance()).powi(2)).exp(),
        deviation: mean(&|h| off(h, rot)),
        anchors: offsets.iter().map(|o| wrap(rot + o)).collect(),
    }
}

/// Moves a hue towards its nearest anchor.
pub fn pull(h: f64, anchors: &[f64], strength: f64) -> f64 {
    let d = anchors
        .iter()
        .map(|&a| hue_delta(h, a))
        .min_by(|a, b| a.abs().total_cmp(&b.abs()))
        .unwrap_or(0.0);
    wrap(h + d * strength)
}

/// A palette around `base`, dark to light: an even lightness ladder, vivid in the middle and quieter at both ends.
pub fn generate(base: Rgb, scheme: Scheme, count: usize, seed: u64) -> Result<Vec<Rgb>, String> {
    if !(1..=12).contains(&count) {
        return Err("count must be between 1 and 12".into());
    }
    let mut rng = Rng::new(seed ^ 0x6861_726d);
    let mut jitter = |amount: f64| match seed {
        0 => 0.0,
        _ => amount * (rng.f64() * 2.0 - 1.0),
    };
    let [bl, bc, bh] = to_oklch(base);
    // A grey base has no hue of its own, so it is partnered with restrained, warm-led tints.
    let (hue, vividness) = if bc < 0.015 {
        (wrap(60.0 + jitter(180.0)), 0.35)
    } else {
        (bh, (bc / max_chroma(bl, bh).max(0.01)).clamp(0.12, 1.0))
    };
    let half = 0.33 * (count as f64 / 5.0).min(1.0);
    let mut slots: Vec<f64> = (0..count)
        .map(|i| 0.61 - half + 2.0 * half * i as f64 / (count.max(2) - 1) as f64)
        .collect();
    // The base takes the rung it is closest to.
    slots.sort_by(|a, b| (a - bl).abs().total_cmp(&(b - bl).abs()));
    slots.remove(0);
    // Mid-lightness rungs carry the most colour, so partner hues claim those first.
    slots.sort_by(|a, b| (a - 0.65).abs().total_cmp(&(b - 0.65).abs()));
    let offsets = scheme.offsets();
    let mut out = vec![base];
    for (i, slot) in slots.into_iter().enumerate() {
        let l = slot + jitter(0.06);
        let h = wrap(hue + offsets[(i + 1) % offsets.len()] + jitter(6.0));
        let quiet = 1.0 - 1.3 * (l - 0.62).abs() - 0.07 * (i / offsets.len()) as f64;
        let rel = (vividness * quiet * (1.0 + jitter(0.2))).clamp(0.05, 1.0);
        let gap = |c: &Rgb| {
            let d = out.iter().map(|&o| delta_e(o, *c));
            d.fold(f64::MAX, f64::min)
        };
        let mut best = None;
        for step in [0., 1., -1., 2., -2., 3., -3., 4., -4.] {
            let l = (l + step * 0.03f64).clamp(0.12, 0.98);
            let c = from_oklch([l, (rel * max_chroma(l, h)).min(0.26), h]);
            if best.is_none_or(|b| gap(&c) > gap(&b)) {
                best = Some(c);
            }
            if best.is_some_and(|b| gap(&b) >= 10.0) {
                break;
            }
        }
        out.extend(best);
    }
    out.sort_by(|a, b| to_oklab(*a)[0].total_cmp(&to_oklab(*b)[0]));
    Ok(out)
}

#[cfg(test)]
mod tests {
    use super::*;

    fn best(h: &[f64]) -> Fit {
        fit(&h.iter().map(|&h| (h, 1.0)).collect::<Vec<_>>()).remove(0)
    }

    #[test]
    fn textbook_palettes_score_high() {
        for (hues, want) in [
            (vec![40.0, 42.0, 40.0], Monochromatic),
            (vec![350.0, 10.0, 35.0], Analogous),
            (vec![20.0, 200.0, 22.0], Complementary),
            (vec![10.0, 160.0, 220.0], Split),
            (vec![300.0, 60.0, 180.0], Triadic),
            (vec![15.0, 105.0, 195.0, 285.0], Tetradic),
        ] {
            let f = best(&hues);
            assert_eq!(f.scheme, want, "{hues:?} {f:?}");
            assert!(f.score > 0.85 && f.deviation < 3.0, "{f:?}");
            assert!(f.anchors.iter().all(|a| (0.0..360.0).contains(a)));
        }
        assert!(fit(&[]).is_empty());
    }

    #[test]
    fn random_palettes_score_low() {
        let mut rng = Rng::new(5);
        let mut score = || best(&[0; 6].map(|_| rng.f64() * 360.0)).score;
        let mean = (0..300).map(|_| score()).sum::<f64>() / 300.0;
        assert!(mean < 0.3, "{mean}");
    }

    #[test]
    fn generated_palettes_are_distinct_and_contain_the_base() {
        for base in [
            "#c2410c", "#1e3a8a", "#808080", "#000000", "#ffffff", "#fff200", "#8fb8a0",
        ] {
            let base = parse_hex(base).unwrap();
            for scheme in ALL {
                for (count, seed) in (1..=12).flat_map(|c| (0..3).map(move |s| (c, s))) {
                    let p = generate(base, scheme, count, seed).unwrap();
                    assert_eq!(p.len(), count);
                    assert!(p.contains(&base));
                    for (i, a) in p.iter().enumerate() {
                        for b in &p[i + 1..] {
                            let d = delta_e(*a, *b);
                            assert!(d > 2.5, "{scheme:?} {count} {seed} {a:?} {b:?} {d}");
                        }
                    }
                }
            }
        }
    }

    #[test]
    fn generated_hues_follow_the_scheme() {
        let base = parse_hex("#c2410c").unwrap();
        let p = generate(base, Complementary, 5, 0).unwrap();
        let off = |c: &Rgb| hue_delta(to_oklch(base)[2], to_oklch(*c)[2]).abs();
        assert!(p.iter().all(|c| !(8.0..=172.0).contains(&off(c))), "{p:?}");
        assert!(p.iter().any(|c| off(c) > 172.0));
        assert!(to_oklab(p[4])[0] - to_oklab(p[0])[0] > 0.4, "{p:?}");
        assert_eq!(p, generate(base, Complementary, 5, 0).unwrap());
        assert_ne!(p, generate(base, Complementary, 5, 1).unwrap());
        assert!(generate(base, Triadic, 0, 0).is_err());
        assert!(generate(base, Triadic, 13, 0).is_err());
    }
}
