"""Whether two parts touch: only the faces that are near each other are measured, and the first that touch end it.

The least distance of two whole shapes takes seconds on a part with many faces, as every face is measured against every other.
"""

from __future__ import annotations

import numpy as np
from OCP.Bnd import Bnd_Box
from OCP.BRep import BRep_Tool
from OCP.BRepAdaptor import BRepAdaptor_Surface
from OCP.BRepBndLib import BRepBndLib
from OCP.BRepClass3d import BRepClass3d_SolidClassifier
from OCP.BRepExtrema import BRepExtrema_DistShapeShape
from OCP.BRepMesh import BRepMesh_IncrementalMesh
from OCP.GeomAbs import GeomAbs_Plane
from OCP.gp import gp_Pnt
from OCP.TopAbs import TopAbs_IN, TopAbs_ShapeEnum
from OCP.TopExp import TopExp_Explorer
from OCP.TopLoc import TopLoc_Location
from OCP.TopoDS import TopoDS, TopoDS_Shape


def _box(shape: TopoDS_Shape) -> np.ndarray:
    found = Bnd_Box()
    BRepBndLib.Add_s(shape, found, False)
    low, high = found.CornerMin(), found.CornerMax()
    return np.array([[low.X(), low.Y(), low.Z()], [high.X(), high.Y(), high.Z()]])


#: mm the triangles of a plane may miss its round edges by.
COARSE = 0.05


def _triangles(shape: TopoDS_Shape) -> np.ndarray:
    face = TopoDS.Face(shape)
    if BRepAdaptor_Surface(face).GetType() != GeomAbs_Plane:
        return np.empty((0, 3, 3))
    BRepMesh_IncrementalMesh(face, COARSE, False, 0.3, False)
    where = TopLoc_Location()
    found = BRep_Tool.Triangulation_s(face, where)
    if found is None:
        return np.empty((0, 3, 3))
    move = where.Transformation()
    spots = [found.Node(k + 1).Transformed(move).Coord() for k in range(found.NbNodes())]
    threes = [found.Triangle(k + 1).Get() for k in range(found.NbTriangles())]
    return np.array(spots)[np.array(threes, dtype=int) - 1]


def _misses(triangles: np.ndarray, box: np.ndarray) -> bool:
    """Does no triangle reach into the box? By the separating axes of a triangle and a box, all triangles at once."""
    if len(triangles) == 0:
        return False
    middle, half = box.mean(0), (box[1] - box[0]) / 2
    at = triangles - middle
    sides = np.roll(at, -1, 1) - at
    crossed = np.cross(np.eye(3)[None, :, None], sides[:, None]).reshape(len(at), 9, 3)
    ways = np.concatenate([np.broadcast_to(np.eye(3), (len(at), 3, 3)), crossed], 1)
    ways = np.concatenate([ways, np.cross(sides[:, 0], sides[:, 1])[:, None]], 1)
    spread = np.einsum("twi,tci->twc", ways, at)
    reach = np.abs(ways) @ half
    return bool(((spread.min(2) > reach) | (spread.max(2) < -reach)).any(1).all())


class Skin:
    """A part's faces, each with the box round it."""

    def __init__(self, shape: TopoDS_Shape):
        self.shape = shape
        self.faces: list[TopoDS_Shape] = []
        walk = TopExp_Explorer(shape, TopAbs_ShapeEnum.TopAbs_FACE)
        while walk.More():
            self.faces.append(walk.Current())
            walk.Next()
        self.boxes = np.array([_box(face) for face in self.faces]).reshape(-1, 2, 3)
        self.low, self.high = self.boxes[:, 0].min(0), self.boxes[:, 1].max(0)
        corner = TopExp_Explorer(shape, TopAbs_ShapeEnum.TopAbs_VERTEX)
        #: Some point of the part.
        self.spot = _box(corner.Current()).mean(0) if corner.More() else self.boxes[0].mean(0)
        self._flats: dict[int, np.ndarray] = {}
        self._judge: BRepClass3d_SolidClassifier | None = None

    def holds(self, spot: np.ndarray) -> bool:
        """Is the point inside the part?"""
        if (spot < self.low).any() or (spot > self.high).any():
            return False
        # Made once: it looks at every face of the part, and the next point costs next to nothing.
        self._judge = self._judge or BRepClass3d_SolidClassifier(self.shape)
        self._judge.Perform(gp_Pnt(*map(float, spot)), 1e-6)
        return self._judge.State() == TopAbs_IN

    def flat(self, k: int) -> np.ndarray:
        """Face `k` as triangles, when it is a plane: they fill it without its windows. Nothing for any other face."""
        if k not in self._flats:
            self._flats[k] = _triangles(self.faces[k])
        return self._flats[k]

    def boxes_at(self, place: np.ndarray) -> np.ndarray:
        """The boxes round the faces when the part stands at `place`: never too small."""
        middle, half = self.boxes.mean(1), (self.boxes[:, 1] - self.boxes[:, 0]) / 2
        at = middle @ place[:3, :3].T + place[:3, 3]
        wide = half @ np.abs(place[:3, :3]).T
        return np.stack([at - wide, at + wide], 1)


def _gaps(one: Skin, other: Skin, place: np.ndarray) -> np.ndarray:
    """How far the boxes of each two faces are from each other. Below 0 they lie in each other."""
    mine, its = one.boxes, other.boxes_at(place)
    return np.maximum(mine[:, None, 0] - its[None, :, 1], its[None, :, 0] - mine[:, None, 1]).max(2)


def _nested(one: Skin, other: Skin, place: np.ndarray) -> bool:
    """No faces meet, so the one is all inside the other or all outside: one point of each says which."""
    back = np.linalg.inv(place)
    return one.holds(place[:3, :3] @ other.spot + place[:3, 3]) or other.holds(
        back[:3, :3] @ one.spot + back[:3, 3]
    )


def touch(one: Skin, other: Skin, place: np.ndarray, where: TopLoc_Location, within: float) -> bool:
    """Is some point of `other`, which stands at `place` (the same as `where`), no further than `within` from `one`, or inside it?"""
    gaps = _gaps(one, other, place)
    its, mine = other.boxes_at(place), one.boxes_at(np.linalg.inv(place))
    near = np.argwhere(gaps <= within)
    # Those whose boxes lie deepest in each other first: they are the likeliest to touch.
    for i, j in near[np.argsort(gaps[near[:, 0], near[:, 1]])]:
        far = within + 2 * COARSE
        if _misses(one.flat(i), its[j] + [[-far], [far]]) or _misses(
            other.flat(j), mine[i] + [[-far], [far]]
        ):
            continue
        gap = BRepExtrema_DistShapeShape(one.faces[i], other.faces[j].Moved(where))
        if gap.IsDone() and gap.Value() <= within:
            return True
    return _nested(one, other, place)
