//! `kinemate-dwg <in.dxf> <out.dwg>` writes the DXF as a DWG, opens the DWG again and prints what
//! is in it, one JSON line for each thing. Who starts it compares that with the sheet it drew.

use std::{env, error::Error, process::ExitCode};

use acadrust::{entities::EntityCommon, types::Vector3, CadDocument, DwgReader, DwgWriter, DxfReader, EntityType};
use serde_json::{json, Value};

fn at(p: &Vector3) -> [f64; 2] {
    [p.x, p.y]
}

fn row(kind: &str, common: &EntityCommon, numbers: Vec<f64>, words: &str) -> Value {
    json!({ "kind": kind, "layer": common.layer, "linetype": common.linetype, "colour": common.color.index(), "numbers": numbers, "words": words })
}

/// One thing of the drawing as plain numbers, in the order the sheet has them. Angles are in radians.
fn told(entity: &EntityType) -> Value {
    match entity {
        EntityType::Line(e) => row("line", &e.common, [at(&e.start), at(&e.end)].concat(), ""),
        EntityType::Circle(e) => row("circle", &e.common, vec![e.center.x, e.center.y, e.radius], ""),
        EntityType::Arc(e) => {
            row("arc", &e.common, vec![e.center.x, e.center.y, e.radius, e.start_angle, e.end_angle], "")
        }
        EntityType::LwPolyline(e) => {
            let mut numbers = vec![f64::from(u8::from(e.is_closed))];
            numbers.extend(e.vertices.iter().flat_map(|v| [v.location.x, v.location.y]));
            row("path", &e.common, numbers, "")
        }
        EntityType::Solid(e) => {
            let corners = [&e.first_corner, &e.second_corner, &e.third_corner, &e.fourth_corner];
            row("fill", &e.common, corners.iter().flat_map(|p| at(p)).collect(), "")
        }
        EntityType::Text(e) => {
            let p = &e.insertion_point;
            let mut said = row("text", &e.common, vec![p.x, p.y, e.height, e.rotation], &e.value);
            said["style"] = json!(e.style);
            said
        }
        other => json!({ "kind": format!("{other:?}").split('(').next() }),
    }
}

fn tell(doc: &CadDocument) {
    for layer in doc.layers.iter() {
        let (colour, width) = (layer.color.index(), layer.line_weight.value());
        println!("{}", json!({ "kind": "layer", "layer": layer.name, "linetype": layer.line_type, "colour": colour, "width": width }));
    }
    for line in doc.line_types.iter() {
        let dashes: Vec<f64> = line.elements.iter().map(|e| e.length).collect();
        println!("{}", json!({ "kind": "linetype", "linetype": line.name, "dashes": dashes }));
    }
    for style in doc.text_styles.iter() {
        println!("{}", json!({ "kind": "style", "style": style.name, "font": style.font_file }));
    }
    doc.entities().for_each(|entity| println!("{}", told(entity)));
}

fn run() -> Result<(), Box<dyn Error>> {
    let files: Vec<String> = env::args().skip(1).collect();
    let [from, to] = files.as_slice() else {
        return Err("Say the DXF to read and the DWG to write.".into());
    };
    DwgWriter::write_to_file(to, &DxfReader::from_file(from)?.read()?)?;
    tell(&DwgReader::from_file(to)?.read()?);
    Ok(())
}

fn main() -> ExitCode {
    match run() {
        Ok(()) => ExitCode::SUCCESS,
        Err(why) => {
            eprintln!("{why}");
            ExitCode::FAILURE
        }
    }
}
