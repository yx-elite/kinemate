"""Writes a given machine again with its changed parts in it. Every other part, name, colour and place stays as the file had it."""

from __future__ import annotations

import re
from collections import Counter
from pathlib import Path

import numpy as np
from kinemate_worker.step_doc import label_name
from OCP.collections import Sequence_TDF_Label
from OCP.Quantity import Quantity_Color
from OCP.TDataStd import TDataStd_TreeNode
from OCP.TDF import TDF_Label
from OCP.XCAFDoc import (
    XCAFDoc,
    XCAFDoc_ColorTool,
    XCAFDoc_ColorType,
    XCAFDoc_DocumentTool,
    XCAFDoc_Location,
    XCAFDoc_ShapeTool,
)

from .check import location, rows
from .given import Given, Placed
from .step import new_document, save, titled

KINDS = (XCAFDoc_ColorType.XCAFDoc_ColorSurf, XCAFDoc_ColorType.XCAFDoc_ColorGen)


def _listed(assembly: TDF_Label) -> list[TDF_Label]:
    found = Sequence_TDF_Label()
    XCAFDoc_ShapeTool.GetComponents_s(assembly, found, False)
    return list(found)


def _shown(component: TDF_Label) -> TDF_Label:
    """What a placed copy points to."""
    found = TDF_Label()
    XCAFDoc_ShapeTool.GetReferredShape_s(component, found)
    return found


def _points(component: TDF_Label, to: TDF_Label) -> None:
    """Lets a placed copy point to another shape. Its name, its place and its order stay."""
    link = XCAFDoc.ShapeRefGUID_s()
    node = TDataStd_TreeNode.Set_s(component, link)
    node.Remove()
    TDataStd_TreeNode.Set_s(to, link).Append(node)


class _Writer:
    def __init__(self, given: Given):
        self.given = given
        self.tool = XCAFDoc_DocumentTool.ShapeTool_s(given.doc.Main())
        self.colours = XCAFDoc_DocumentTool.ColorTool_s(given.doc.Main())
        #: How many places of the tree show each shape: one that only one place shows can be changed as it is.
        self.uses = Counter(self._tag(path) for path in given.tree)
        self.own: dict[str, TDF_Label] = {}
        self.made: dict[tuple[str, int], TDF_Label] = {}

    def _tag(self, path: str) -> int:
        return int(self.given.tree[path].node.RefLabel.Tag())

    def _place_of(self, path: str) -> int:
        """Its number among what its sub-assembly holds."""
        node = self.given.tree[path]
        tag = node.node.Label.Tag()
        above = self.given.tree[str(node.parent)].node.RefLabel
        return next(k for k, one in enumerate(_listed(above)) if one.Tag() == tag)

    def component(self, path: str) -> TDF_Label:
        """The placed copy at `path`, in sub-assemblies that no other place of the tree shows."""
        return _listed(self.assembly(str(self.given.tree[path].parent)))[self._place_of(path)]

    def assembly(self, path: str) -> TDF_Label:
        if path in self.own:
            return self.own[path]
        node = self.given.tree[path]
        if node.parent is None:
            label = node.node.RefLabel
        else:
            placed = self.component(path)
            label = _shown(placed)
            if self.uses[self._tag(path)] > 1:
                self.uses[self._tag(path)] -= 1
                label = self._copied(label)
                _points(placed, label)
        self.own[path] = label
        return label

    def _copied(self, old: TDF_Label) -> TDF_Label:
        new = self.tool.NewShape()
        self._dressed(old, new, label_name(old))
        for one in _listed(old):
            placed = self.tool.AddComponent(new, _shown(one), XCAFDoc_ShapeTool.GetLocation_s(one))
            self._dressed(one, placed, label_name(one))
        return new

    def _dressed(self, old: TDF_Label, new: TDF_Label, name: str) -> None:
        titled(new, name)
        for kind in KINDS:
            colour = Quantity_Color()
            if XCAFDoc_ColorTool.GetColor_s(old, kind, colour):
                self.colours.SetColor(new, colour, kind)

    def put(self, path: str, part: Placed, every: bool) -> None:
        """Gives the copy at `path` its new shape or place. `every`: no copy of the old shape is left, so the name can stay."""
        was = self.given.parts[path]
        alone = self.given.tree[path].parent is None
        if part.body.mark != was.body.mark:
            old = self.given.tree[path].node.RefLabel
            if alone:
                self.tool.SetShape(old, part.body.shape)
                return
            key = (part.body.mark, old.Tag())
            if key not in self.made:
                name = label_name(old)
                self.made[key] = self.tool.AddShape(part.body.shape, False)
                self._dressed(old, self.made[key], name if every else f"{name} changed")
            _points(self.component(path), self.made[key])
            if self.tool.IsFree_s(old):
                # Nothing shows it any more, and a shape nobody shows would be a machine of its own in the file.
                self.tool.RemoveShape(old, True)
        if alone or np.allclose(part.place, was.place, atol=1e-9):
            return
        placed = self.component(path)
        # The place in its sub-assembly, from the place in the machine: the sub-assemblies above don't move.
        inside = rows(XCAFDoc_ShapeTool.GetLocation_s(placed))
        XCAFDoc_Location.Set_s(placed, location(inside @ np.linalg.inv(was.place) @ part.place))


def write(given: Given, now: dict[str, Placed], file: Path) -> None:
    """Writes the machine with `now` in the place of what it had."""
    writer = _Writer(given)
    new = {path: part for path, part in now.items() if part is not given.parts[path]}
    left = {
        given.parts[path].body.mark
        for path, part in now.items()
        if part.body.mark == given.parts[path].body.mark
    }
    for path, part in new.items():
        writer.put(path, part, given.parts[path].body.mark not in left)
    writer.tool.UpdateAssemblies()
    save(given.doc, file)


def write_alone(
    given: Given, now: dict[str, Placed], own: list[str], folder: Path
) -> dict[str, str]:
    """Each new shape of the parts at `own` as a STEP file, in its own frame. Gives the file's name for each part that has it."""
    folder.mkdir(parents=True, exist_ok=True)
    files: dict[str, str] = {}
    made: dict[str, str] = {}
    for path in own:
        part = now[path]
        if part.body.mark == given.parts[path].body.mark:
            continue
        if part.body.mark not in made:
            name = label_name(given.tree[path].node.RefLabel) or path.split("/")[-1]
            plain = re.sub(r"[^A-Za-z0-9 ._-]+", "-", name).strip(" .") or "Part"
            file = (
                f"{plain}.step"
                if f"{plain}.step" not in made.values()
                else f"{plain} {part.body.mark[:4]}.step"
            )
            doc, tool = new_document()
            titled(tool.AddShape(part.body.shape, False), name)
            save(doc, folder / file)
            made[part.body.mark] = file
        files[path] = made[part.body.mark]
    return files
