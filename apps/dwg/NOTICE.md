# What this program is built with

`kinemate-dwg` reads and writes drawings with [acadrust](https://github.com/hakanaktt/acadrust) 0.7.0,
unchanged, under the [Mozilla Public License 2.0](https://opensource.org/licenses/MPL-2.0). Its source is
at that address and on crates.io. Who gets this program must get this notice with it.

Parts of acadrust's DWG code come from ACadSharp, Copyright (c) 2021 Albert Domenech, under the MIT
License. Its full text is in `THIRD_PARTY_NOTICES.md` of acadrust.

Build it from the repo root with `cargo build --release --manifest-path apps/dwg/Cargo.toml`. Without it every drawing still has
its PDF and its DXF.
