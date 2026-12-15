import json
from pathlib import Path

from kinemate_test_machines import linkage
from kinemate_test_machines.cad import part_name


def test_writes_each_linkage_with_every_part_its_truth_names(tmp_path: Path) -> None:
    paths = linkage.write(tmp_path)
    steps = [path.name for path in paths if path.suffix == ".step"]
    assert steps == [f"{name}.step" for name in linkage.MACHINES]
    for name in linkage.MACHINES:
        step = (tmp_path / f"{name}.step").read_text(encoding="cp1252")
        truth = json.loads((tmp_path / f"{name}.truth.json").read_text(encoding="utf-8"))
        named = [path for group in truth["groups"] for path in group["parts"]] + truth["still"]
        assert all(f"'{part_name(path)}'" in step for path in named)
        ids = {group["id"] for group in truth["groups"]}
        assert all(pin["pin"] in ids and pin["to"] in ids for pin in truth["pins"])
