//! Colour spaces, gamut mapping and colour-difference metrics.
use std::sync::LazyLock;

pub type Rgb = [u8; 3];
pub type V3 = [f64; 3];

static LINEAR: LazyLock<[f64; 256]> = LazyLock::new(|| {
    std::array::from_fn(|i| {
        let v = i as f64 / 255.0;
        if v <= 0.04045 {
            v / 12.92
        } else {
            ((v + 0.055) / 1.055).powf(2.4)
        }
    })
});

pub fn parse_hex(s: &str) -> Result<Rgb, String> {
    let bad = || format!("'{s}' is not a colour: expected #rrggbb");
    let d = s.strip_prefix('#').ok_or_else(bad)?;
    if d.len() != 6 || !d.bytes().all(|b| b.is_ascii_hexdigit()) {
        return Err(bad());
    }
    let n = u32::from_str_radix(d, 16).map_err(|_| bad())?;
    Ok([(n >> 16) as u8, (n >> 8) as u8, n as u8])
}

pub fn to_hex([r, g, b]: Rgb) -> String {
    format!("#{r:02x}{g:02x}{b:02x}")
}

pub fn to_linear(c: Rgb) -> V3 {
    c.map(|v| LINEAR[v as usize])
}

pub fn from_linear(c: V3) -> Rgb {
    c.map(|v| {
        let v = v.clamp(0.0, 1.0);
        let s = if v <= 0.0031308 {
            v * 12.92
        } else {
            1.055 * v.powf(1.0 / 2.4) - 0.055
        };
        (s * 255.0).round() as u8
    })
}

pub fn mul(m: &[V3; 3], v: V3) -> V3 {
    m.map(|r| r[0] * v[0] + r[1] * v[1] + r[2] * v[2])
}

pub fn to_oklab(c: Rgb) -> V3 {
    let lms = mul(
        &[
            [0.4122214708, 0.5363325363, 0.0514459929],
            [0.2119034982, 0.6806995451, 0.1073969566],
            [0.0883024619, 0.2817188376, 0.6299787005],
        ],
        to_linear(c),
    )
    .map(f64::cbrt);
    mul(
        &[
            [0.2104542553, 0.7936177850, -0.0040720468],
            [1.9779984951, -2.4285922050, 0.4505937099],
            [0.0259040371, 0.7827717662, -0.8086757660],
        ],
        lms,
    )
}

fn oklab_to_linear(lab: V3) -> V3 {
    let lms = mul(
        &[
            [1.0, 0.3963377774, 0.2158037573],
            [1.0, -0.1055613458, -0.0638541728],
            [1.0, -0.0894841775, -1.2914855480],
        ],
        lab,
    )
    .map(|v| v * v * v);
    mul(
        &[
            [4.0767416621, -3.3077115913, 0.2309699292],
            [-1.2684380046, 2.6097574011, -0.3413193965],
            [-0.0041960863, -0.7034186147, 1.7076147010],
        ],
        lms,
    )
}

/// Achromatic colours get exactly c = 0, h = 0.
pub fn lab_to_lch([l, a, b]: V3) -> V3 {
    let c = a.hypot(b);
    if c < 1e-4 {
        return [l, 0.0, 0.0];
    }
    [l, c, wrap(b.atan2(a).to_degrees())]
}

pub fn lch_to_lab([l, c, h]: V3) -> V3 {
    let (s, k) = h.to_radians().sin_cos();
    [l, c * k, c * s]
}

pub fn to_oklch(c: Rgb) -> V3 {
    lab_to_lch(to_oklab(c))
}

/// Hue into [0, 360).
pub fn wrap(h: f64) -> f64 {
    let h = h.rem_euclid(360.0);
    if h >= 360.0 {
        0.0
    } else {
        h
    }
}

/// Signed shortest rotation from `a` to `b`, in (-180, 180].
pub fn hue_delta(a: f64, b: f64) -> f64 {
    let d = wrap(b - a);
    if d > 180.0 {
        d - 360.0
    } else {
        d
    }
}

fn in_gamut(lch: V3) -> bool {
    oklab_to_linear(lch_to_lab(lch))
        .iter()
        .all(|v| (-1e-4..=1.0001).contains(v))
}

/// Largest displayable chroma at this lightness and hue.
pub fn max_chroma(l: f64, h: f64) -> f64 {
    let (mut lo, mut hi) = (0.0, 0.4);
    for _ in 0..24 {
        let mid = (lo + hi) / 2.0;
        if in_gamut([l, mid, h]) {
            lo = mid
        } else {
            hi = mid
        }
    }
    lo
}

/// Gamut maps by reducing chroma at constant lightness and hue.
pub fn from_oklch([l, c, h]: V3) -> Rgb {
    if l >= 1.0 {
        return [255; 3];
    }
    if l <= 0.0 {
        return [0; 3];
    }
    let c = if in_gamut([l, c, h]) {
        c
    } else {
        c.min(max_chroma(l, h))
    };
    from_linear(oklab_to_linear(lch_to_lab([l, c, h])))
}

/// Degrees, percent, percent.
pub fn to_hsl(c: Rgb) -> V3 {
    let [r, g, b] = c.map(|v| v as f64 / 255.0);
    let (max, min) = (r.max(g).max(b), r.min(g).min(b));
    let (l, d) = ((max + min) / 2.0, max - min);
    if d == 0.0 {
        return [0.0, 0.0, l * 100.0];
    }
    let h = if max == r {
        (g - b) / d
    } else if max == g {
        (b - r) / d + 2.0
    } else {
        (r - g) / d + 4.0
    };
    [
        wrap(h * 60.0),
        d / (1.0 - (2.0 * l - 1.0).abs()) * 100.0,
        l * 100.0,
    ]
}

pub fn luminance(c: Rgb) -> f64 {
    let [r, g, b] = to_linear(c);
    0.2126 * r + 0.7152 * g + 0.0722 * b
}

pub fn contrast(a: Rgb, b: Rgb) -> f64 {
    let (a, b) = (luminance(a), luminance(b));
    (a.max(b) + 0.05) / (a.min(b) + 0.05)
}

/// CIE L*a*b* (D65).
fn to_cielab(c: Rgb) -> V3 {
    let xyz = mul(
        &[
            [0.4123907993, 0.3575843394, 0.1804807884],
            [0.2126390059, 0.7151686788, 0.0721923154],
            [0.0193308187, 0.1191947798, 0.9505321522],
        ],
        to_linear(c),
    );
    let f = |t: f64| {
        if t > 216.0 / 24389.0 {
            t.cbrt()
        } else {
            (24389.0 / 27.0 * t + 16.0) / 116.0
        }
    };
    let (x, y, z) = (
        f(xyz[0] / 0.9504559271),
        f(xyz[1]),
        f(xyz[2] / 1.0890577508),
    );
    [116.0 * y - 16.0, 500.0 * (x - y), 200.0 * (y - z)]
}

pub fn delta_e(a: Rgb, b: Rgb) -> f64 {
    if a == b {
        return 0.0;
    }
    ciede2000(to_cielab(a), to_cielab(b))
}

fn ciede2000(p: V3, q: V3) -> f64 {
    let c7 = |c: f64| (c.powi(7) / (c.powi(7) + 25f64.powi(7))).sqrt();
    let g = 0.5 * (1.0 - c7((p[1].hypot(p[2]) + q[1].hypot(q[2])) / 2.0));
    let (a1, a2) = (p[1] * (1.0 + g), q[1] * (1.0 + g));
    let (c1, c2) = (a1.hypot(p[2]), a2.hypot(q[2]));
    let hue = |a: f64, b: f64| {
        if a == 0.0 && b == 0.0 {
            0.0
        } else {
            wrap(b.atan2(a).to_degrees())
        }
    };
    let (h1, h2) = (hue(a1, p[2]), hue(a2, q[2]));
    let grey = c1 * c2 == 0.0;
    let dh = if grey { 0.0 } else { hue_delta(h1, h2) };
    let hm = if grey {
        h1 + h2
    } else if (h1 - h2).abs() <= 180.0 {
        (h1 + h2) / 2.0
    } else {
        wrap((h1 + h2 + 360.0) / 2.0)
    };
    let cos = |d: f64| d.to_radians().cos();
    let (lm, cm) = ((p[0] + q[0]) / 2.0, (c1 + c2) / 2.0);
    let t = 1.0 - 0.17 * cos(hm - 30.0) + 0.24 * cos(2.0 * hm) + 0.32 * cos(3.0 * hm + 6.0)
        - 0.20 * cos(4.0 * hm - 63.0);
    let l50 = (lm - 50.0).powi(2);
    let dl = (q[0] - p[0]) / (1.0 + 0.015 * l50 / (20.0 + l50).sqrt());
    let dc = (c2 - c1) / (1.0 + 0.045 * cm);
    let dh = 2.0 * (c1 * c2).sqrt() * (dh / 2.0).to_radians().sin() / (1.0 + 0.015 * cm * t);
    let theta = 60.0 * (-((hm - 275.0) / 25.0).powi(2)).exp();
    let rt = -2.0 * c7(cm) * theta.to_radians().sin();
    (dl * dl + dc * dc + dh * dh + rt * dc * dh).max(0.0).sqrt()
}

pub fn dist(a: V3, b: V3) -> f64 {
    ((a[0] - b[0]).powi(2) + (a[1] - b[1]).powi(2) + (a[2] - b[2]).powi(2)).sqrt()
}

/// -1 (azure) to +1 (orange), fading to 0 for greys.
pub fn temperature([_, c, h]: V3) -> f64 {
    (h - 55.0).to_radians().cos() * (1.0 - (-c / 0.04).exp())
}

/// Chroma-weighted mean temperature of (lch, weight) pairs.
pub fn mean_temperature(colors: impl Iterator<Item = (V3, f64)>) -> f64 {
    let (num, den) = colors.fold((0.0, 0.0), |(n, d), (lch, w)| {
        (n + w * lch[1] * temperature(lch), d + w * lch[1])
    });
    if den > 1e-9 {
        num / den
    } else {
        0.0
    }
}

/// Nearest colour to `fg` reaching `target` contrast on `bg`, moving only lightness (and chroma if out of gamut).
pub fn fix_contrast(fg: Rgb, bg: Rgb, target: f64) -> Result<Option<Rgb>, String> {
    if !target.is_finite() || target < 1.0 {
        return Err("target contrast must be a number from 1 to 21".into());
    }
    if contrast(fg, bg) >= target {
        return Ok(Some(fg));
    }
    let [l0, c, h] = to_oklch(fg);
    let origin = to_oklab(fg);
    let walk = |end: f64| {
        // Requiring the same side of bg as the end point keeps the predicate monotonic.
        let ok = |l: f64| {
            let rgb = from_oklch([l, c, h]);
            contrast(rgb, bg) >= target && (luminance(rgb) > luminance(bg)) == (end > 0.5)
        };
        if !ok(end) {
            return None;
        }
        let (mut bad, mut good) = (l0, end);
        for _ in 0..24 {
            let mid = (bad + good) / 2.0;
            if ok(mid) {
                good = mid
            } else {
                bad = mid
            }
        }
        Some(from_oklch([good, c, h]))
    };
    Ok([walk(0.0), walk(1.0)]
        .into_iter()
        .flatten()
        .min_by(|a, b| dist(to_oklab(*a), origin).total_cmp(&dist(to_oklab(*b), origin))))
}

#[cfg(test)]
mod tests {
    use super::*;

    fn rgb(h: &str) -> Rgb {
        parse_hex(h).unwrap()
    }
    fn near(a: V3, b: V3, tol: f64) {
        assert!((0..3).all(|i| (a[i] - b[i]).abs() < tol), "{a:?} vs {b:?}");
    }

    #[test]
    fn hex_parsing() {
        assert_eq!(rgb("#0aFf10"), [10, 255, 16]);
        assert_eq!(to_hex([10, 255, 16]), "#0aff10");
        for bad in [
            "", "#fff", "ffffff", "#gggggg", "#12345é", "#+12345", "#1234567",
        ] {
            assert!(parse_hex(bad).is_err(), "{bad}");
        }
    }

    #[test]
    fn known_oklch_and_hsl() {
        near(to_oklch(rgb("#ff0000")), [0.62796, 0.25768, 29.234], 1e-3);
        near(to_oklch(rgb("#00ff00")), [0.86644, 0.29483, 142.495], 1e-3);
        near(to_oklch(rgb("#0000ff")), [0.45201, 0.31321, 264.052], 1e-3);
        near(to_oklch(rgb("#ffffff")), [1.0, 0.0, 0.0], 1e-4);
        assert_eq!(to_oklch(rgb("#808080"))[1..], [0.0, 0.0]);
        near(to_hsl(rgb("#3366cc")), [220.0, 60.0, 50.0], 1e-9);
        near(to_hsl(rgb("#ff0080")), [329.882353, 100.0, 50.0], 1e-5);
        near(to_hsl(rgb("#000000")), [0.0, 0.0, 0.0], 1e-12);
    }

    #[test]
    fn every_hex_round_trips_and_gamut_maps_safely() {
        for n in (0..1u32 << 24).step_by(997) {
            let c = [(n >> 16) as u8, (n >> 8) as u8, n as u8];
            assert_eq!(from_oklch(to_oklch(c)), c);
        }
        for h in (0..360).step_by(15) {
            for l in [0.02, 0.3, 0.6, 0.9, 0.99] {
                let out = to_oklch(from_oklch([l, 0.4, h as f64]));
                // Near black one 8-bit step is already a large move in L.
                let tolerance = if l < 0.1 { 0.04 } else { 0.01 };
                assert!((out[0] - l).abs() < tolerance, "L {l} {h}: {out:?}");
                if out[1] > 0.04 && l > 0.1 {
                    assert!(hue_delta(h as f64, out[2]).abs() < 3.0, "hue {h} {out:?}");
                }
            }
        }
        assert_eq!(from_oklch([1.0, 0.2, 10.0]), [255; 3]);
        assert_eq!(from_oklch([0.0, 0.2, 10.0]), [0; 3]);
    }

    #[test]
    #[rustfmt::skip]
    fn ciede2000_sharma_reference() {
        let pairs = [
            ([50.0, 2.6772, -79.7751], [50.0, 0.0, -82.7485], 2.0425),
            ([50.0, 3.1571, -77.2803], [50.0, 0.0, -82.7485], 2.8615),
            ([50.0, -1.3802, -84.2814], [50.0, 0.0, -82.7485], 1.0000),
            ([50.0, 0.0, 0.0], [50.0, -1.0, 2.0], 2.3669),
            ([50.0, 2.49, -0.001], [50.0, -2.49, 0.0009], 7.1792),
            ([50.0, 2.49, -0.001], [50.0, -2.49, 0.0011], 7.2195),
            ([50.0, 2.5, 0.0], [50.0, 0.0, -2.5], 4.3065),
            ([50.0, 2.5, 0.0], [73.0, 25.0, -18.0], 27.1492),
            ([50.0, 2.5, 0.0], [56.0, -27.0, -3.0], 31.9030),
            ([60.2574, -34.0099, 36.2677], [60.4626, -34.1751, 39.4387], 1.2644),
            ([22.7233, 20.0904, -46.6940], [23.0331, 14.9730, -42.5619], 2.0373),
            ([90.8027, -2.0831, 1.4410], [91.1528, -1.6435, 0.0447], 1.4441),
            ([2.0776, 0.0795, -1.1350], [0.9033, -0.0636, -0.5514], 0.9082),
        ];
        for (a, b, want) in pairs {
            let got = ciede2000(a, b);
            assert!((got - want).abs() < 1e-4, "{a:?} {b:?} {got}");
            assert!((ciede2000(b, a) - got).abs() < 1e-9);
        }
    }

    #[test]
    fn wcag_and_temperature() {
        assert!((contrast([0; 3], [255; 3]) - 21.0).abs() < 1e-9);
        assert!((contrast(rgb("#767676"), [255; 3]) - 4.54).abs() < 0.01);
        assert!(temperature(to_oklch(rgb("#ff7a1a"))) > 0.9);
        assert!(temperature(to_oklch(rgb("#1a7aff"))) < -0.8);
        assert_eq!(temperature(to_oklch(rgb("#777777"))), 0.0);
    }

    #[test]
    fn fix_contrast_is_tight_and_minimal() {
        for (fg, bg) in [
            ("#8899ff", "#ffffff"),
            ("#ff8800", "#777777"),
            ("#223311", "#101010"),
            ("#808080", "#808080"),
        ] {
            let (fg, bg) = (rgb(fg), rgb(bg));
            for target in [3.0, 4.5] {
                let out = fix_contrast(fg, bg, target).unwrap().unwrap();
                let got = contrast(out, bg);
                assert!(
                    got >= target && got < target + 0.25,
                    "{fg:?} {bg:?} {target} {got}"
                );
            }
        }
        assert_eq!(fix_contrast([0; 3], [255; 3], 7.0), Ok(Some([0; 3])));
        assert_eq!(fix_contrast([9; 3], [128; 3], 15.0), Ok(None));
        assert_eq!(fix_contrast([9; 3], [255; 3], 22.0), Ok(None));
        assert!(fix_contrast([0; 3], [255; 3], f64::NAN).is_err());
    }
}
