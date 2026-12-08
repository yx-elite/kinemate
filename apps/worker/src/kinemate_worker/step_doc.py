"""The one place that opens a STEP file with OpenCascade, and walks its parts tree."""

from __future__ import annotations

from collections.abc import Callable, Iterator
from dataclasses import dataclass
from pathlib import Path

from OCP.IFSelect import IFSelect_RetDone
from OCP.Message import Message, Message_Gravity
from OCP.OCP.collections import Sequence_TDF_Label
from OCP.STEPCAFControl import STEPCAFControl_Reader
from OCP.TCollection import TCollection_ExtendedString
from OCP.TDataStd import TDataStd_Name
from OCP.TDF import TDF_Label
from OCP.TDocStd import TDocStd_Document
from OCP.XCAFApp import XCAFApp_Application
from OCP.XCAFDoc import XCAFDoc_ShapeTool
from OCP.XCAFPrs import (
    XCAFPrs_DocumentExplorer,
    XCAFPrs_DocumentExplorerFlags_None,
    XCAFPrs_DocumentNode,
)

from .tree_paths import TreePaths


def read_step(path: Path, on_step: Callable[[str], None] = lambda _: None) -> TDocStd_Document:
    """The whole STEP file as an OpenCascade document, with names and colours, in mm.

    It takes two long OpenCascade calls that can't tell how far they are: reading the text, then
    building the shapes. `on_step` hears "read" and "shapes" as each one starts."""
    for printer in Message.DefaultMessenger_s().Printers():
        printer.SetTraceLevel(Message_Gravity.Message_Fail)
    doc = TDocStd_Document(TCollection_ExtendedString("MDTV-XCAF"))
    XCAFApp_Application.GetApplication_s().InitDocument(doc)
    reader = STEPCAFControl_Reader()
    reader.SetNameMode(True)
    reader.SetColorMode(True)
    on_step("read")
    if reader.ReadFile(str(path)) != IFSelect_RetDone:
        raise ValueError(f"could not read the STEP file {path}")
    on_step("shapes")
    if not reader.Transfer(doc):
        raise ValueError(f"could not build the shapes of the STEP file {path}")
    return doc


# OpenCascade names a copy that has no name of its own "=>[" and the label it points to.
_UNNAMED = "=>["


@dataclass(frozen=True)
class TreeNode:
    """One sub-assembly or part placed in the tree, with its path and its parent's path. `index`
    is its place in OpenCascade's walk through the document, unnamed copies included."""

    path: str
    parent: str | None
    node: XCAFPrs_DocumentNode
    is_assembly: bool
    index: int


def walk(doc: TDocStd_Document) -> Iterator[TreeNode]:
    """Every node of the tree, parents first, each with its path from `TreePaths`.

    The tree is the STEP file's product tree, as the quick scan sees it. OpenCascade turns a part
    whose shape is built from shared pieces (STEP "mapped items") into an assembly of unnamed
    copies. Such a part stays one part here, and its unnamed copies are left out.
    """
    paths = TreePaths()
    stack: list[str] = []
    folded_at: int | None = None
    explorer = XCAFPrs_DocumentExplorer(doc, XCAFPrs_DocumentExplorerFlags_None)
    index = 0
    while explorer.More():
        node = explorer.Current()
        depth = explorer.CurrentDepth()
        if folded_at is None or depth <= folded_at:
            folded_at = None
            del stack[depth:]
            parent = stack[-1] if stack else None
            path = paths.path(parent, label_name(node.Label))
            stack.append(path)
            is_assembly = node.IsAssembly and not _only_unnamed_copies(node.RefLabel)
            if node.IsAssembly and not is_assembly:
                folded_at = depth
            yield TreeNode(path, parent, node, is_assembly, index)
        explorer.Next()
        index += 1


def _only_unnamed_copies(label: TDF_Label) -> bool:
    components = Sequence_TDF_Label()
    XCAFDoc_ShapeTool.GetComponents_s(label, components, False)
    return all(label_name(component).startswith(_UNNAMED) for component in components)


def label_name(label: TDF_Label) -> str:
    attribute = TDataStd_Name()
    if not label.FindAttribute(TDataStd_Name.GetID_s(), attribute):
        return ""
    return attribute.Get().ToExtString()
