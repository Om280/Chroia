//! Writes shared/color-fixtures.json, the values every other implementation of the colour maths is tested against.
//! cargo run --example fixtures
use chroia_engine::{color::*, vision};

#[rustfmt::skip]
const COLORS: [&str; 60] = [
    "#000000", "#010101", "#0a0a0a", "#1c1c1c", "#333333", "#555555", "#777777", "#808080",
    "#999999", "#bbbbbb", "#dddddd", "#f5f5f5", "#fefefe", "#ffffff", "#ff0000", "#00ff00",
    "#0000ff", "#ffff00", "#00ffff", "#ff00ff", "#800000", "#008000", "#000080", "#808000",
    "#008080", "#800080", "#010000", "#000100", "#000001", "#fffffe", "#ffa500", "#ff7f50",
    "#c2410c", "#8b4513", "#d2b48c", "#f5e6ca", "#927835", "#53663e", "#2a3a30", "#7c9a8e",
    "#436581", "#1e3a8a", "#0ea5e9", "#22d3ee", "#14b8a6", "#10b981", "#84cc16", "#fde047",
    "#facc15", "#f43f5e", "#e11d48", "#be185d", "#ec4899", "#fbcfe8", "#c4b5fd", "#7c3aed",
    "#4c1d95", "#312e81", "#22303c", "#0b0f14",
];

fn main() -> Result<(), Box<dyn std::error::Error>> {
    let rgb = COLORS.map(|h| parse_hex(h).unwrap());
    let colors: Vec<String> = rgb
        .iter()
        .map(|&c| {
            let seen = ["protanopia", "deuteranopia", "tritanopia", "achromatopsia"].map(|v| {
                let out = vision::simulate(c, v.parse().unwrap(), 1.0).unwrap();
                format!("\"{v}\": \"{}\"", to_hex(out))
            });
            let list = |v: V3| format!("[{:.6}, {:.6}, {:.6}]", v[0], v[1], v[2]);
            let (hex, hsl, oklch) = (to_hex(c), list(to_hsl(c)), list(to_oklch(c)));
            format!(
                r#"    {{"hex": "{hex}", "rgb": {c:?}, "hsl": {hsl}, "oklch": {oklch}, "vision": {{{}}}}}"#,
                seen.join(", ")
            )
        })
        .collect();
    // Two strides pair near neighbours as well as unrelated colours.
    let pairs: Vec<String> = (0..20)
        .flat_map(|i| [(3 * i, 3 * i + 1), (i, (17 * i + 14) % 60)])
        .map(|(i, j)| {
            let (a, b) = (rgb[i], rgb[j]);
            format!(
                r#"    {{"a": "{}", "b": "{}", "contrast": {:.6}, "delta_e": {:.6}}}"#,
                to_hex(a),
                to_hex(b),
                contrast(a, b),
                delta_e(a, b)
            )
        })
        .collect();
    std::fs::write(
        concat!(env!("CARGO_MANIFEST_DIR"), "/../shared/color-fixtures.json"),
        format!(
            "{{\n  \"colors\": [\n{}\n  ],\n  \"pairs\": [\n{}\n  ]\n}}\n",
            colors.join(",\n"),
            pairs.join(",\n")
        ),
    )?;
    println!("{} colours, {} pairs", colors.len(), pairs.len());
    Ok(())
}
