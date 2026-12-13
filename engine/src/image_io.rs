//! Decoding, orientation, linear-light downsampling and thumbnails.
use crate::color::{dist, from_linear, to_linear, to_oklab, Rgb, V3};
use image::{DynamicImage, ImageDecoder, ImageReader, Limits};
use rayon::prelude::*;
use std::io::Cursor;
use std::panic::{catch_unwind, AssertUnwindSafe};

const MAX_PIXELS: u64 = 80_000_000;
const MAX_ALLOC: u64 = 640 << 20;
const SAMPLE_SIDE: usize = 384;

/// One image reduced to at most 384 px on its long side; transparent cells are dropped.
pub struct Sample {
    pub width: u32,
    pub height: u32,
    pub pixels: Vec<Pixel>,
}

#[derive(Clone, Copy)]
pub struct Pixel {
    pub rgb: Rgb,
    /// 0..1, how uniform the neighbourhood is. Low on edges, where averaging invents in-between colours.
    pub flat: f32,
    pub x: f32,
    pub y: f32,
}

/// Clustering space: OKLab with logarithmic chroma. Pale mint, cream and sky differ by little chroma yet read as
/// different colours, while the same step between two vivid reds is invisible.
pub fn metric([l, a, b]: V3) -> V3 {
    let c = a.hypot(b);
    let k = if c > 1e-9 {
        0.35 * (c / 0.1).ln_1p() / c
    } else {
        3.5
    };
    [l, k * a, k * b]
}

fn friendly(e: image::ImageError) -> String {
    match e {
        image::ImageError::Unsupported(_) => "unsupported image format",
        image::ImageError::Limits(_) => "image is too large",
        _ => "image is damaged or incomplete",
    }
    .into()
}

fn decoder(bytes: &[u8]) -> Result<impl ImageDecoder + '_, String> {
    let mut reader = ImageReader::new(Cursor::new(bytes))
        .with_guessed_format()
        .map_err(|_| "image could not be read")?;
    let mut limits = Limits::default();
    limits.max_alloc = Some(MAX_ALLOC);
    reader.limits(limits);
    let dec = reader.into_decoder().map_err(friendly)?;
    let (w, h) = dec.dimensions();
    if w == 0 || h == 0 {
        return Err("image is empty".into());
    }
    if w as u64 * h as u64 > MAX_PIXELS {
        return Err("image is larger than 80 megapixels".into());
    }
    Ok(dec)
}

/// Third-party decoders run on untrusted bytes, so a panic there becomes an ordinary error.
fn guarded<T>(f: impl FnOnce() -> Result<T, String>) -> Result<T, String> {
    catch_unwind(AssertUnwindSafe(f)).unwrap_or_else(|_| Err("image is damaged".into()))
}

/// Pixel count from the header alone, 0 if unreadable.
pub fn pixel_count(bytes: &[u8]) -> u64 {
    guarded(|| decoder(bytes).map(|d| d.dimensions())).map_or(0, |(w, h)| w as u64 * h as u64)
}

/// The JPEG decoder pads missing data with grey, which would be reported as the picture's main colour. A complete
/// file has an end-of-image marker after its last scan header.
fn truncated_jpeg(bytes: &[u8]) -> bool {
    let last = |marker: u8| bytes.windows(2).rposition(|w| w == [0xff, marker]);
    bytes.starts_with(&[0xff, 0xd8]) && last(0xd9) < last(0xda)
}

pub fn decode(bytes: &[u8]) -> Result<DynamicImage, String> {
    guarded(|| {
        if truncated_jpeg(bytes) {
            return Err("image is damaged or incomplete".into());
        }
        let mut dec = decoder(bytes)?;
        let orientation = dec.orientation().map_err(friendly)?;
        let mut img = DynamicImage::from_decoder(dec).map_err(friendly)?;
        img.apply_orientation(orientation);
        Ok(img)
    })
}

pub fn sample(bytes: &[u8]) -> Result<Sample, String> {
    let img = decode(bytes)?;
    let (width, height) = (img.width(), img.height());
    let (w, h) = (width as usize, height as usize);
    let long = w.max(h).max(SAMPLE_SIDE);
    let fit = |v: usize| ((v * SAMPLE_SIDE + long / 2) / long).max(1);
    let (ow, oh) = (fit(w), fit(h));
    let cells = if img.color().has_alpha() {
        downsample::<4>(img.into_rgba8().as_raw(), w, h, ow, oh)
    } else {
        downsample::<3>(img.into_rgb8().as_raw(), w, h, ow, oh)
    };
    let labs: Vec<Option<V3>> = cells
        .iter()
        .map(|c| c.map(|c| metric(to_oklab(c))))
        .collect();
    let flatness = |i: usize, lab: V3| {
        let (x, y) = (i % ow, i / ow);
        let (mut near, mut all) = (0.0f32, 0.0f32);
        for ny in y.saturating_sub(1)..(y + 2).min(oh) {
            for nx in x.saturating_sub(1)..(x + 2).min(ow) {
                all += 1.0;
                if labs[ny * ow + nx].is_some_and(|o| dist(o, lab) < 0.08) {
                    near += 1.0;
                }
            }
        }
        (near / all).powi(3)
    };
    let pixels: Vec<Pixel> = (0..cells.len())
        .filter_map(|i| {
            Some(Pixel {
                rgb: cells[i]?,
                flat: flatness(i, labs[i]?),
                x: ((i % ow) as f32 + 0.5) / ow as f32,
                y: ((i / ow) as f32 + 0.5) / oh as f32,
            })
        })
        .collect();
    if pixels.is_empty() {
        return Err("image is fully transparent".into());
    }
    Ok(Sample {
        width,
        height,
        pixels,
    })
}

/// Area average in linear light. A cell survives if at least half of its pixels are at least half opaque.
fn downsample<const N: usize>(
    raw: &[u8],
    w: usize,
    h: usize,
    ow: usize,
    oh: usize,
) -> Vec<Option<Rgb>> {
    let lut: [f32; 256] = std::array::from_fn(|v| to_linear([v as u8; 3])[0] as f32);
    let rows: Vec<Vec<Option<Rgb>>> = (0..oh)
        .into_par_iter()
        .map(|oy| {
            let mut acc = vec![([0f32; 3], 0usize, 0usize); ow];
            for y in oy * h / oh..(oy + 1) * h / oh {
                let row = &raw[y * w * N..(y + 1) * w * N];
                for (ox, (sum, n, total)) in acc.iter_mut().enumerate() {
                    let span = ox * w / ow..(ox + 1) * w / ow;
                    *total += span.len();
                    for p in row[span.start * N..span.end * N].as_chunks::<N>().0 {
                        if N == 4 && p[3] < 128 {
                            continue;
                        }
                        *n += 1;
                        for k in 0..3 {
                            sum[k] += lut[p[k] as usize];
                        }
                    }
                }
            }
            acc.into_iter()
                .map(|(sum, n, total)| {
                    (n * 2 >= total).then(|| from_linear(sum.map(|v| v as f64 / n as f64)))
                })
                .collect()
        })
        .collect();
    rows.concat()
}

/// Oriented JPEG on white, without metadata. Never enlarges.
pub fn thumbnail(bytes: &[u8], max_side: u32) -> Result<Vec<u8>, String> {
    if !(1..=8192).contains(&max_side) {
        return Err("max_side must be between 1 and 8192".into());
    }
    let mut img = decode(bytes)?;
    if img.width().max(img.height()) > max_side {
        img = img.thumbnail(max_side, max_side);
    }
    let rgb = if img.color().has_alpha() {
        let rgba = img.into_rgba8();
        image::RgbImage::from_fn(rgba.width(), rgba.height(), |x, y| {
            let [r, g, b, a] = rgba.get_pixel(x, y).0.map(u32::from);
            image::Rgb([r, g, b].map(|v| ((v * a + 255 * (255 - a) + 127) / 255) as u8))
        })
    } else {
        img.into_rgb8()
    };
    let mut out = Vec::new();
    image::codecs::jpeg::JpegEncoder::new_with_quality(&mut out, 86)
        .encode_image(&rgb)
        .map_err(friendly)?;
    Ok(out)
}

#[cfg(test)]
pub mod tests {
    use super::*;
    use image::{ImageFormat, RgbImage, RgbaImage};

    pub fn encode(img: impl Into<DynamicImage>, format: ImageFormat) -> Vec<u8> {
        let mut out = Cursor::new(vec![]);
        img.into().write_to(&mut out, format).unwrap();
        out.into_inner()
    }

    pub fn png(w: u32, h: u32, f: impl FnMut(u32, u32) -> Rgb) -> Vec<u8> {
        let mut f = f;
        encode(
            RgbImage::from_fn(w, h, |x, y| image::Rgb(f(x, y))),
            ImageFormat::Png,
        )
    }

    /// JPEG, left half red and right half blue, with an EXIF orientation tag.
    fn oriented_jpeg(orientation: u8) -> Vec<u8> {
        let img = RgbImage::from_fn(64, 32, |x, _| {
            image::Rgb(if x < 32 { [255, 0, 0] } else { [0, 0, 255] })
        });
        let jpeg = encode(img, ImageFormat::Jpeg);
        let mut exif =
            b"\xff\xe1\x00\x22Exif\0\0MM\0\x2a\0\0\0\x08\0\x01\x01\x12\0\x03\0\0\0\x01\0".to_vec();
        exif.extend([orientation, 0, 0, 0, 0, 0, 0]);
        [&jpeg[..2], &exif, &jpeg[2..]].concat()
    }

    #[test]
    fn exif_orientation_is_applied_everywhere() {
        let bytes = oriented_jpeg(6); // rotate 90 clockwise: left edge becomes the top
        let s = sample(&bytes).unwrap();
        assert_eq!((s.width, s.height), (32, 64));
        let top = s.pixels[3].rgb;
        assert!(top[0] > 200 && top[2] < 60, "{top:?}");
        let thumb = thumbnail(&bytes, 20).unwrap();
        let img = image::load_from_memory(&thumb).unwrap().into_rgb8();
        assert_eq!(img.dimensions(), (10, 20));
        assert!(img.get_pixel(5, 2).0[0] > 200);
        assert!(!thumb.windows(4).any(|w| w == b"Exif"));
    }

    #[test]
    fn downsampling_averages_light_not_code_values() {
        let s = sample(&png(768, 768, |x, y| [((x + y) % 2 * 255) as u8; 3])).unwrap();
        assert_eq!(s.pixels.len(), 384 * 384);
        assert_eq!(s.pixels[500].rgb, [188; 3]);
    }

    #[test]
    fn transparency() {
        let img = RgbaImage::from_fn(100, 100, |x, _| {
            image::Rgba(if x < 40 {
                [0, 200, 0, 255]
            } else {
                [255, 0, 0, 90]
            })
        });
        let bytes = encode(img, ImageFormat::Png);
        let s = sample(&bytes).unwrap();
        assert_eq!(s.pixels.len(), 4000);
        assert!(s.pixels.iter().all(|p| p.rgb == [0, 200, 0]));
        let thumb = image::load_from_memory(&thumbnail(&bytes, 50).unwrap()).unwrap();
        assert!(thumb.into_rgb8().get_pixel(45, 25).0[1] > 140); // blended on white, not black
        let clear = encode(RgbaImage::new(9, 9), ImageFormat::Png);
        assert!(sample(&clear).err().unwrap().contains("transparent"));
    }

    #[test]
    fn every_advertised_format_decodes() {
        let img = RgbImage::from_pixel(20, 10, image::Rgb([200, 30, 60]));
        for f in [
            ImageFormat::Jpeg,
            ImageFormat::Png,
            ImageFormat::WebP,
            ImageFormat::Gif,
            ImageFormat::Bmp,
            ImageFormat::Tiff,
        ] {
            let s = sample(&encode(img.clone(), f)).unwrap();
            assert_eq!((s.width, s.height), (20, 10), "{f:?}");
        }
        let grey = encode(image::GrayImage::new(8, 8), ImageFormat::Png);
        assert_eq!(sample(&grey).unwrap().pixels.len(), 64);
    }

    #[test]
    fn damaged_input_is_an_error_not_a_panic() {
        let good = png(60, 60, |x, y| [x as u8, y as u8, 9]);
        let jpeg = oriented_jpeg(1);
        for bad in [
            &b""[..],
            b"hello world",
            &good[..good.len() / 2],
            &jpeg[..40],
            &jpeg[..jpeg.len() - 40],
        ] {
            assert!(sample(bad).is_err());
            assert!(thumbnail(bad, 50).is_err());
            assert_eq!(pixel_count(b"nope"), 0);
        }
        for i in (0..jpeg.len()).step_by(7) {
            let mut broken = jpeg.clone();
            broken[i] ^= 0xff;
            let _ = sample(&broken);
        }
        assert!(thumbnail(&good, 0).is_err());
        assert_eq!(
            sample(&png(1, 1, |_, _| [1, 2, 3])).unwrap().pixels[0].flat,
            1.0
        );
    }

    #[test]
    fn oversized_header_is_rejected_before_decoding() {
        let mut bmp = encode(RgbImage::new(2, 2), ImageFormat::Bmp);
        bmp[18..22].copy_from_slice(&20_000u32.to_le_bytes());
        bmp[22..26].copy_from_slice(&20_000u32.to_le_bytes());
        assert!(sample(&bmp).err().unwrap().contains("large"));
    }
}
