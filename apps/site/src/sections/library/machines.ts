// The machines of the library. Each fact is from the machine's own page in the library's repository.
import type { In, Text } from "../../shared/language/language.ts";
import { LIBRARY_REPO } from "../../site.ts";

type Step = { file: string; size: string };
export type Machine = {
  /** Its name in the pictures, and its folder in the library. */
  id: string;
  folder: string;
  name: Text;
  says: Text;
  /** What its picture shows. */
  alt: Text;
  parts: string;
  step: Step;
  /** A second file of the same machine, and what is different in it. */
  other?: Step & { words: Text };
};
export const MACHINES: Machine[] = [
  {
    id: "cell",
    folder: "palletizing-cell",
    name: { en: "Palletizing cell PZ-2400", zh: "码垛单元 PZ-2400" },
    says: { en: "A robot takes cartons from a conveyor and stacks 24 of them on a pallet.", zh: "机器人从输送机上取下纸箱，在托盘上码放 24 个。" },
    alt: { en: "The palletizing cell: a yellow robot behind a fence, pallets and a conveyor", zh: "码垛单元：围栏内的黄色机器人、托盘和输送机" },
    parts: "10,264",
    step: { file: "palletizing-cell-vg400", size: "76 MB" },
    other: { words: { en: "With the other gripper", zh: "使用另一种夹爪" }, file: "palletizing-cell-vb400", size: "74 MB" },
  },
  {
    id: "rotary",
    folder: "rotary-assembly",
    name: { en: "Rotary assembly machine RA-800", zh: "转台式装配设备 RA-800" },
    says: { en: "A round table with eight stations puts a small air pressure regulator together.", zh: "八工位转台，组装小型气动调压阀。" },
    alt: { en: "The rotary assembly machine: a white base and a clear guard round a table", zh: "转台式装配设备：白色机座，转台四周有透明防护罩" },
    parts: "4,215",
    step: { file: "rotary-assembly-ra800", size: "29 MB" },
    other: { words: { en: "The design before the change", zh: "更改前的设计" }, file: "rotary-assembly-ra800-before", size: "27 MB" },
  },
  {
    id: "amr",
    folder: "telescopic-amr",
    name: { en: "Telescopic AMR TA-600", zh: "伸缩式 AMR TA-600" },
    says: { en: "A vehicle with no driver takes a pallet from the floor and puts it into a low rack.", zh: "无人驾驶车辆从地面取起托盘，放入低层货架。" },
    alt: { en: "The telescopic AMR: a white vehicle with two orange and black forks", zh: "伸缩式 AMR：白色车体和两个橙黑色货叉" },
    parts: "3,054",
    step: { file: "telescopic-amr-ta600", size: "28 MB" },
  },
];
export const stepOf = ({ folder }: In<Machine>, { file }: Step) => `${LIBRARY_REPO}/releases/download/${folder}-1/${file}.step`;
export const pageOf = ({ folder }: In<Machine>) => `${LIBRARY_REPO}/tree/main/models/${folder}`;
