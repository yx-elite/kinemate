"""The one place that opens a STEP file with OpenCascade, saves and opens its fast reopen copy,
and walks its parts tree."""

from __future__ import annotations

import os
import shutil
import sys
from collections.abc import Callable, Iterator
from contextlib import contextmanager
from dataclasses import dataclass
from pathlib import Path

from OCP.BinXCAFDrivers import (
    BinXCAFDrivers,
    BinXCAFDrivers_DocumentRetrievalDriver,
)
from OCP.IFSelect import IFSelect_RetDone
from OCP.Interface import Interface_Static
from OCP.Message import Message, Message_Gravity
from OCP.OCP.collections import Sequence_TDF_Label
from OCP.PCDM import PCDM_ReaderStatus, PCDM_StoreStatus
from OCP.STEPCAFControl import STEPCAFControl_Reader
from OCP.TCollection import TCollection_ExtendedString
from OCP.TDataStd import TDataStd_Name
from OCP.TDF import TDF_Label
from OCP.TDocStd import TDocStd_Document
from OCP.XCAFApp import XCAFApp_Application
from OCP.XCAFDoc import XCAFDoc_DocumentTool, XCAFDoc_ShapeTool
from OCP.XCAFPrs import (
    XCAFPrs_DocumentExplorer,
    XCAFPrs_DocumentExplorerFlags_None,
    XCAFPrs_DocumentNode,
)

from .scan import BOM, OLD_LETTERS, PIECE, text_page
from .tree_paths import TreePaths


def read_step(
    path: Path, on_step: Callable[[str], None] = lambda _: None, work: Path | None = None
) -> TDocStd_Document:
    """The whole STEP file as an OpenCascade document, with names and colours, in mm.

    It takes two long OpenCascade calls that can't tell how far they are: reading the text, then
    building the shapes. `on_step` hears "read" and "shapes" as each one starts. `work` is the job's
    folder, for a copy it may need while it reads.

    A change to how this reads, such as a new setting or a new OpenCascade, changes what a fast
    reopen copy holds: raise READ_RECIPE in packages/workspace/src/paths.ts with it, so no copy
    made the old way is opened."""
    for printer in Message.DefaultMessenger_s().Printers():
        printer.SetTraceLevel(Message_Gravity.Message_Fail)
    # In OpenCascade's binary format, so save_copy can write it as it is.
    doc = _application().NewDocument(_FORMAT, TDocStd_Document(_FORMAT))[0]
    reader = STEPCAFControl_Reader()
    # After the reader, which sets OpenCascade's defaults the first time: the scan's rule for raw
    # letters, so a name gives the same path here as in the scan.
    page = "CP1252" if text_page(path) == OLD_LETTERS else "UTF8"
    Interface_Static.SetCVal_s("read.step.codepage", page)
    reader.SetNameMode(True)
    reader.SetColorMode(True)
    on_step("read")
    with _without_mark(path, work) as plain:
        read = reader.ReadFile(str(plain))
    if read != IFSelect_RetDone:
        raise ValueError(f"could not read the STEP file {path}")
    on_step("shapes")
    if not reader.Transfer(doc):
        raise ValueError(f"could not build the shapes of the STEP file {path}")
    return doc


@contextmanager
def _without_mark(path: Path, work: Path | None) -> Iterator[Path]:
    """The STEP file at `path` for OpenCascade, which can't read one that starts with a byte order
    mark: a copy without it then, in `work` or beside it, for as long as it is read."""
    with path.open("rb") as file:
        if file.read(len(BOM)) != BOM:
            yield path
            return
        plain = (work or path.parent) / f".plain-{path.name}"
        try:
            with plain.open("wb") as copy:
                shutil.copyfileobj(file, copy, PIECE)
            yield plain
        finally:
            plain.unlink(missing_ok=True)


# OpenCascade's own binary format for a document: shapes, names, colours and tree, already built.
_FORMAT = TCollection_ExtendedString("BinXCAF")
# How a file in that format starts.
_MAGIC = b"BINFILE"


def _application() -> XCAFApp_Application:
    application = XCAFApp_Application.GetApplication_s()
    BinXCAFDrivers.DefineFormat_s(application)
    return application


def _file_name(path: Path) -> TCollection_ExtendedString:
    """`path` for OpenCascade's document calls. They read a Python text as Latin-1 unless told it is
    UTF-8, so a folder such as C:\\Users\\José would not be found."""
    return TCollection_ExtendedString(str(path), True)


def save_copy(doc: TDocStd_Document, path: Path, work: Path) -> None:
    """Saves the fast reopen copy of a document `read_step` made, in one step: a reader sees all
    of it or none of it. The copy only saves time, so a failure, such as a full disk, is only
    logged. Until it is whole it stands in `work`, the job's folder: Cancel can stop the worker
    before it deletes it, and then it goes with that folder."""
    temp = work / f".saving-{path.name}"
    try:
        path.parent.mkdir(parents=True, exist_ok=True)
        status = _application().SaveAs(doc, _file_name(temp))
        if status != PCDM_StoreStatus.PCDM_SS_OK:
            raise OSError(f"OpenCascade said {status.name}")
        os.replace(temp, path)
    except Exception as error:
        print(f"Kinemate couldn't save the fast reopen copy {path}: {error}", file=sys.stderr)
        temp.unlink(missing_ok=True)


def open_copy(path: Path) -> TDocStd_Document | None:
    """The document saved by `save_copy`, or None when the copy is broken."""
    # OpenCascade crashes on a file that isn't its binary format at all, so check that first.
    with path.open("rb") as file:
        if file.read(len(_MAGIC)) != _MAGIC:
            print(f"Kinemate couldn't open the fast reopen copy {path}.", file=sys.stderr)
            return None
    doc = TDocStd_Document(_FORMAT)
    reader = BinXCAFDrivers_DocumentRetrievalDriver()
    try:
        reader.Read(_file_name(path), doc, _application())
    except Exception as error:
        print(f"Kinemate couldn't open the fast reopen copy {path}: {error}", file=sys.stderr)
        return None
    if reader.GetStatus() != PCDM_ReaderStatus.PCDM_RS_OK or not _has_shapes(doc):
        print(f"Kinemate couldn't open the fast reopen copy {path}.", file=sys.stderr)
        return None
    return doc


def _has_shapes(doc: TDocStd_Document) -> bool:
    roots = Sequence_TDF_Label()
    XCAFDoc_DocumentTool.ShapeTool_s(doc.Main()).GetFreeShapes(roots)
    return roots.Length() > 0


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
