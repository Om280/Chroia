//! Colour-vision deficiency simulation (Machado, Oliveira and Fernandes 2009), in linear RGB.
use crate::color::{from_linear, luminance, mul, to_linear, Rgb, V3};

#[derive(Clone, Copy, Debug, PartialEq)]
pub enum Vision {
    Protanopia,
    Deuteranopia,
    Tritanopia,
    Achromatopsia,
}

impl std::str::FromStr for Vision {
    type Err = String;
    fn from_str(s: &str) -> Result<Self, String> {
        Ok(match s {
            "protanopia" => Self::Protanopia,
            "deuteranopia" => Self::Deuteranopia,
            "tritanopia" => Self::Tritanopia,
            "achromatopsia" => Self::Achromatopsia,
            _ => return Err(format!("unknown vision type '{s}'")),
        })
    }
}

const PROTAN: [V3; 3] = [
    [0.152286, 1.052583, -0.204868],
    [0.114503, 0.786281, 0.099216],
    [-0.003882, -0.048116, 1.051998],
];
const DEUTAN: [V3; 3] = [
    [0.367322, 0.860646, -0.227968],
    [0.280085, 0.672501, 0.047413],
    [-0.011820, 0.042940, 0.968881],
];
const TRITAN: [V3; 3] = [
    [1.255528, -0.076749, -0.178779],
    [-0.078411, 0.930809, 0.147602],
    [0.004733, 0.691367, 0.303900],
];

/// Severity below 1 blends linearly towards normal vision.
pub fn simulate(c: Rgb, vision: Vision, severity: f64) -> Result<Rgb, String> {
    if !(0.0..=1.0).contains(&severity) {
        return Err("severity must be between 0 and 1".into());
    }
    let lin = to_linear(c);
    let seen = match vision {
        Vision::Protanopia => mul(&PROTAN, lin),
        Vision::Deuteranopia => mul(&DEUTAN, lin),
        Vision::Tritanopia => mul(&TRITAN, lin),
        Vision::Achromatopsia => [luminance(c); 3],
    };
    Ok(from_linear(std::array::from_fn(|i| {
        lin[i] + (seen[i] - lin[i]) * severity
    })))
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::color::delta_e;
    use Vision::*;

    #[test]
    fn greys_and_zero_severity_are_untouched() {
        for row in [PROTAN, DEUTAN, TRITAN].iter().flatten() {
            assert!((row.iter().sum::<f64>() - 1.0).abs() < 2e-6);
        }
        for v in [Protanopia, Deuteranopia, Tritanopia, Achromatopsia] {
            for g in [0, 60, 128, 255] {
                assert_eq!(simulate([g; 3], v, 1.0), Ok([g; 3]));
            }
            assert_eq!(simulate([12, 200, 90], v, 0.0), Ok([12, 200, 90]));
        }
    }

    #[test]
    fn confuses_the_right_hues() {
        let gap = |v, a, b| {
            let s = |c| simulate(c, v, 1.0).unwrap();
            delta_e(s(a), s(b)) / delta_e(a, b)
        };
        let (red, green) = ([200, 80, 60], [110, 130, 50]);
        assert!(gap(Deuteranopia, red, green) < 0.45);
        assert!(gap(Tritanopia, red, green) > 0.8);
        assert!(simulate([0; 3], Tritanopia, 1.5).is_err());
        assert!(simulate([0; 3], Tritanopia, f64::NAN).is_err());
    }
}
