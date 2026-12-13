//! cargo run --release --example bench
use chroia_engine::{cluster::analyze, image_io::thumbnail};
use image::{codecs::jpeg::JpegEncoder, Rgb, RgbImage};
use std::time::Instant;

/// Photographic-ish content: gradients, texture and per-pixel grain.
fn jpeg(w: u32, h: u32, salt: u32) -> Vec<u8> {
    let img = RgbImage::from_fn(w, h, |x, y| {
        let (u, v) = (x as f32 / w as f32 * 9.0, y as f32 / h as f32 * 7.0);
        let grain = (x.wrapping_mul(7919) ^ y.wrapping_mul(104_729)) % 23;
        let wave = |p: f32| 118.0 + 80.0 * (u * p + salt as f32).sin() * (v + p).cos();
        Rgb([0.7, 1.1, 1.7].map(|p| (wave(p) + grain as f32) as u8))
    });
    let mut out = vec![];
    JpegEncoder::new_with_quality(&mut out, 90)
        .encode_image(&img)
        .unwrap();
    out
}

fn best_ms(mut f: impl FnMut()) -> u128 {
    let mut time = || {
        let start = Instant::now();
        f();
        start.elapsed().as_millis()
    };
    (0..5).map(|_| time()).min().unwrap()
}

fn main() {
    let big = jpeg(6000, 4000, 1);
    let mb = big.len() as f64 / 1e6;
    let ms = best_ms(|| drop(analyze(&[&big], 20, 0).unwrap()));
    println!("analyse one 24 MP JPEG ({mb:.1} MB): {ms} ms");
    let ms = best_ms(|| drop(thumbnail(&big, 720).unwrap()));
    println!("thumbnail of the same: {ms} ms");
    let pins: Vec<Vec<u8>> = (0..60).map(|i| jpeg(1000, 1500, i)).collect();
    let pins: Vec<&[u8]> = pins.iter().map(|p| &p[..]).collect();
    let ms = best_ms(|| drop(analyze(&pins, 20, 0).unwrap()));
    println!("analyse 60 pins of 1000 x 1500: {ms} ms");
}
