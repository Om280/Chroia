pub mod cluster;
pub mod color;
pub mod compose;
pub mod harmony;
pub mod image_io;
pub mod palette;
mod rng;
pub mod vision;

/// Thin binding layer: convert, release the GIL, turn every failure into ValueError.
#[cfg(feature = "python")]
#[pyo3::pymodule]
mod _native {
    use crate::color::{self, parse_hex, to_hex, Rgb};
    use crate::compose::{PoolColor, Swatch};
    use crate::{cluster, compose as composer, harmony as harmonies, image_io, palette, vision};
    use pyo3::exceptions::PyValueError;
    use pyo3::prelude::*;
    use pyo3::pybacked::PyBackedBytes;
    use pyo3::types::PyBytes;
    use std::panic::{catch_unwind, AssertUnwindSafe};

    fn run<T: Send>(py: Python<'_>, f: impl FnOnce() -> Result<T, String> + Send) -> PyResult<T> {
        py.detach(|| catch_unwind(AssertUnwindSafe(f)))
            .unwrap_or_else(|_| Err("internal engine error".into()))
            .map_err(PyValueError::new_err)
    }

    /// Negative numbers would otherwise surface as OverflowError.
    fn size(v: i64, name: &str) -> PyResult<usize> {
        usize::try_from(v)
            .map_err(|_| PyValueError::new_err(format!("{name} must not be negative")))
    }

    fn colors(hexes: &[String]) -> Result<Vec<Rgb>, String> {
        hexes.iter().map(|h| parse_hex(h)).collect()
    }

    #[pyfunction]
    #[pyo3(signature = (images, max_clusters=20, seed=0))]
    fn analyze_images(
        py: Python<'_>,
        images: Vec<PyBackedBytes>,
        max_clusters: i64,
        seed: i64,
    ) -> PyResult<cluster::Analysis> {
        let max = size(max_clusters, "max_clusters")?;
        run(py, || {
            let images: Vec<&[u8]> = images.iter().map(|b| &b[..]).collect();
            cluster::analyze(&images, max, seed as u64)
        })
    }

    #[pyfunction]
    #[pyo3(signature = (image, max_side=720))]
    fn thumbnail(
        py: Python<'_>,
        image: PyBackedBytes,
        max_side: i64,
    ) -> PyResult<Bound<'_, PyBytes>> {
        let side = u32::try_from(max_side).unwrap_or(0);
        Ok(PyBytes::new(
            py,
            &run(py, || image_io::thumbnail(&image, side))?,
        ))
    }

    #[pyfunction]
    #[pyo3(signature = (clusters, count, interpretation, fidelity=1.0, seed=0, locked=vec![]))]
    fn compose(
        py: Python<'_>,
        clusters: Vec<Bound<'_, PyAny>>,
        count: i64,
        interpretation: &str,
        fidelity: f64,
        seed: i64,
        locked: Vec<(i64, String)>,
    ) -> PyResult<Vec<Swatch>> {
        let pool = clusters
            .iter()
            .map(|c| c.extract::<PoolColor>())
            .collect::<PyResult<Vec<_>>>()
            .map_err(|e| PyValueError::new_err(format!("invalid cluster: {e}")))?;
        let count = size(count, "count")?;
        let locked = locked
            .into_iter()
            .map(|(i, h)| Ok((size(i, "locked index")?, h)))
            .collect::<PyResult<Vec<_>>>()?;
        run(py, || {
            let locked = locked
                .iter()
                .map(|(i, h)| Ok((*i, parse_hex(h)?)))
                .collect::<Result<Vec<_>, String>>()?;
            composer::compose(
                &pool,
                count,
                interpretation.parse()?,
                fidelity,
                seed as u64,
                &locked,
            )
        })
    }

    #[pyfunction]
    fn color_info(py: Python<'_>, hex: &str) -> PyResult<palette::ColorInfo> {
        run(py, || parse_hex(hex).map(palette::color_info))
    }

    #[pyfunction]
    fn oklch_to_hex(py: Python<'_>, l: f64, c: f64, h: f64) -> PyResult<String> {
        run(py, || {
            if !(l.is_finite() && c.is_finite() && h.is_finite()) || c < 0.0 {
                return Err("l, c and h must be finite and c not negative".into());
            }
            Ok(to_hex(color::from_oklch([l, c, h])))
        })
    }

    #[pyfunction]
    fn delta_e(py: Python<'_>, a: &str, b: &str) -> PyResult<f64> {
        run(py, || Ok(color::delta_e(parse_hex(a)?, parse_hex(b)?)))
    }

    #[pyfunction]
    fn contrast_ratio(py: Python<'_>, a: &str, b: &str) -> PyResult<f64> {
        run(py, || Ok(color::contrast(parse_hex(a)?, parse_hex(b)?)))
    }

    #[pyfunction]
    #[pyo3(signature = (base, scheme, count=5, seed=0))]
    fn harmony(
        py: Python<'_>,
        base: &str,
        scheme: &str,
        count: i64,
        seed: i64,
    ) -> PyResult<Vec<String>> {
        let count = size(count, "count")?;
        run(py, || {
            let p = harmonies::generate(parse_hex(base)?, scheme.parse()?, count, seed as u64)?;
            Ok(p.into_iter().map(to_hex).collect())
        })
    }

    #[pyfunction]
    fn fix_contrast(py: Python<'_>, fg: &str, bg: &str, target: f64) -> PyResult<Option<String>> {
        run(py, || {
            Ok(color::fix_contrast(parse_hex(fg)?, parse_hex(bg)?, target)?.map(to_hex))
        })
    }

    #[pyfunction]
    #[pyo3(signature = (hexes, vision, severity=1.0))]
    fn simulate_vision(
        py: Python<'_>,
        hexes: Vec<String>,
        vision: &str,
        severity: f64,
    ) -> PyResult<Vec<String>> {
        run(py, || {
            let vision: vision::Vision = vision.parse()?;
            let seen = |h: &String| Ok(to_hex(vision::simulate(parse_hex(h)?, vision, severity)?));
            hexes.iter().map(seen).collect()
        })
    }

    #[pyfunction]
    #[pyo3(signature = (hexes, weights=None))]
    fn analyze_palette(
        py: Python<'_>,
        hexes: Vec<String>,
        weights: Option<Vec<f64>>,
    ) -> PyResult<palette::PaletteReport> {
        run(py, || {
            palette::analyze(&colors(&hexes)?, weights.as_deref())
        })
    }

    #[pyfunction]
    fn compare_palettes(
        py: Python<'_>,
        a: Vec<String>,
        a_weights: Vec<f64>,
        b: Vec<String>,
        b_weights: Vec<f64>,
    ) -> PyResult<palette::Comparison> {
        run(py, || {
            palette::compare(&colors(&a)?, &a_weights, &colors(&b)?, &b_weights)
        })
    }
}
