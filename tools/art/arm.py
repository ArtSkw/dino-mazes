"""
The puppet's sheet with one arm as pieces of its own (src/game/arm.ts): the friend greets with the body she
stands with, never with another painting of it.

Cut from the plate itself: the upper arm, the forearm with the resting hand. Painted to match (Astra, as
edits of the plate): the body behind the arm, the upper arm's end that the forearm hides, a forearm with an open
hand, one with a scratching hand, the open mouth, lids that laugh. At rest the pieces lie where they were, and the
whole is the plate.

A friend who also cheers has a second sheet, with the other arm in pieces too (`other`), a mouth that laughs, and both
forearms with the palms together (`PALMS`: one painting of the pair, where it lies on the chest, cut along the line they
touch). It is for the one in the maze: all five on the welcome screen with two loose arms each would not fit on the GPU.
Giganto moves no arm: his sheet for the maze has a jaw that comes down when he speaks (`JAWS`), jaw/jaw.json.

  python3 tools/art/arm.py <art/source> [review folder] [rocky|tiny|mazu|bill|giganto] [one: the sheet with one arm, for who has both]

Reads character-<id>-v3 and greeting/<id>; writes public/assets/characters/<id>/arm/arm.json (the puppet's
multiatlas, puppet.py, with `rig.arm` and `rig.mouth`) and arm-0.webp, or both.json and both-0.webp; and corner-0.webp.
Coordinates below: px on the 1254 px source.
"""
from __future__ import annotations

import json
import os
import sys

import numpy as np
from PIL import Image, ImageDraw, ImageFilter

from puppet import CORNER, QUALITY, RIGS, _items, _over, _pack, cut
from v3 import _floor_alpha, _premul_resize, _save_webp

# `upper`, `rest`: the joints on the plate; `seam`: where the upper arm meets the body; `over`: the forearm's upper edge
# where it lies on the upper arm; `hand`: its outline where it lies on the body. Elsewhere the plate's own edge cuts them.
ARMS = {
    "rocky": {
        "upper": {"from": (547.3, 983), "to": (364.7, 1177.3), "out": (94, 32), "half": (32, 32)},
        "rest": {"from": (364.7, 1177.3), "to": (571.7, 1112), "out": (32, 16), "half": (34, 98), "wrist": 68, "knuckles": 130},
        "open": {"from": (627, 1000), "to": (627, 620), "out": (32, 8), "half": (140, 128), "wrist": 170, "knuckles": 285},
        "scratch": {"from": (627, 1000), "to": (627, 640), "out": (32, 40), "half": (48, 234), "wrist": 170, "behind": 120},
        "seam": [(604, 905), (602.7, 916), (598, 933), (589, 950), (585, 962), (578, 973), (571, 987), (566, 997), (559, 1007), (551, 1022), (540, 1040), (524, 1062)],
        "over": [(340, 1172), (350, 1160), (358.5, 1155), (373, 1148), (397, 1139), (420, 1132), (440, 1125), (456, 1118)],
        "hand": [(456, 1118), (473, 1112), (490, 1108), (507, 1106.5), (523, 1107), (537, 1109), (550, 1114), (563.5, 1122), (575, 1133), (583.5, 1145), (588.5, 1158), (590, 1171.5), (587.5, 1185), (580, 1196), (570, 1202), (560, 1203.5), (547, 1201), (535, 1194), (532.5, 1197), (531.5, 1204), (526.5, 1214), (516.5, 1222.5), (505, 1226), (493, 1224), (482, 1216), (470, 1210)],
        # The body's side the arm was in front of, from the neck to the bottom edge: painted without it.
        "side": [(300, 880), (640, 880), (640, 960), (612, 1040), (618, 1100), (640, 1130), (640, 1254), (300, 1254)],
        # Clean stretch of the upper arm its hidden end continues (share of its length).
        "skin": (0.28, 0.57),
        "outline": 5,
        # His other arm grows out of the body's side as this one does: the shoulder stays, the arm bends away from it.
        "other": {
            "upper": {"from": (775, 973), "to": (917, 1180), "out": (94, 34), "half": (36, 36)},
            "rest": {"from": (917, 1180), "to": (700, 1172), "out": (34, 28), "half": (66, 72), "wrist": 68, "knuckles": 130},
            "open": {"from": (627, 1000), "to": (627, 620), "out": (32, 8), "half": (128, 140), "wrist": 170, "knuckles": 285, "scale": 1, "elbow": (627, 1000)},
            "arm": [
                ("free", [(764, 1012), (755, 998), (751, 985), (748, 972), (745, 958), (741, 945), (736, 931), (741, 928), (747, 912), (800, 912), (970, 1140), (970, 1170), (925, 1162)]),
                ("line", [(920, 1158.5), (913, 1156.2), (905, 1154), (895, 1152.4), (885, 1151.4), (875, 1151.4), (871, 1151.4)]),
                ("free", [(868, 1158), (840, 1130), (766, 1016)]),
            ],
            "fore": [
                ("line", [(725, 1199), (718.6, 1203.6), (711.4, 1207), (704, 1207.7), (695.7, 1205.7), (688.6, 1200.7), (682.9, 1193.6), (679.3, 1185.7), (678.3, 1179.3), (679.3, 1171.4), (682.9, 1160), (688.6, 1149.3), (697.1, 1138.6), (707.1, 1129.3), (718.6, 1122), (732.9, 1116.9), (747, 1114), (761.4, 1113.1), (775.7, 1114.3), (790, 1117.4), (804.3, 1122.9), (818.6, 1130.7), (832.9, 1140), (843, 1148.3)]),
                ("line", [(850, 1151), (860, 1151.6), (875, 1151.4), (885, 1151.4), (895, 1152.4), (905, 1154), (913, 1156.2), (920, 1158.5)]),
                ("free", [(930, 1160), (970, 1158), (970, 1220), (798, 1220), (797, 1204)]),
                ("line", [(794.3, 1201.8), (789.3, 1204.3), (782.9, 1214.3), (775.7, 1221.4), (767, 1226.7), (755.7, 1229.6), (744.3, 1227.6), (734.3, 1220.7), (728.6, 1211.4), (726.6, 1202)]),
            ],
            "joint": [(903, 1159), (914, 1162), (924, 1164), (932, 1159), (950, 1140), (965, 1150), (965, 1220), (903, 1220)],
            "round": 31,
            "beside": [(752, 1030), (764, 1012), (800, 1050), (830, 1110), (790, 1120), (770, 1080)],
            # Down the shoulder: where the arm's skin comes out of the scales, softly.
            "seam": [(728, 900), (736, 931), (741, 945), (745, 958), (748, 972), (751, 985), (755, 998), (760, 1012), (763, 1030)],
            "fit": [((775, 973), (775, 973)), ((859, 1135), (862, 1135)), ((920, 1135), (917, 1135))],
            # (Never outside the plate's own edge: that much is not to be taken away at rest.)
            "shift": [(888, 728, 0, 702, 0), (905, 734, -2, 705, 0), (920, 738, 0, 708, 0), (935, 742, 3, 711, 0), (950, 746, 4, 714, 0), (980, 754, 5, 718, 0), (1010, 762, 5, 721, 0), (1040, 771, 3, 725, -1), (1070, 781, 3, 730, -3), (1085, 785, 3, 732, -4), (1100, 789, 2.5, 734, -4), (1115, 793, 0.5, 736, -5), (1135, 796, -1, 738, -5), (1160, 797, -2.5, 740, -4), (1190, 797, -5.5, 742, -4), (1205, 797, -7, 743, -4), (1220, 797, -4, 744, -4), (1235, 799, -3, 745, -3), (1253, 800, 0, 746, -2)],
            "lit": (150, 90, "red"),
            "grows": (-36, 6, 40),
            "mouth": {
                "bottom": 792, "jaw": [(520, 660), (745, 640), (748, 655), (722, 692), (706, 725), (690, 752), (672, 782), (640, 798), (586, 798), (578, 768), (556, 745)],
                "inner": [(531, 672.5), (553, 688), (565, 696), (574, 711), (584, 726), (596, 740), (608, 747), (628, 749.6), (648, 745), (664, 737), (680, 725), (696, 709), (706, 694), (716, 678), (724, 669), (742, 656)],
                "speaks": 0.5,
            },
        },
    },
    # Lines round a piece run clockwise; `ink`: along the painted outline (they are moved to its outer edge), `line`: along the middle of one
    # that lies against something as dark, `free`: anywhere.
    "tiny": {
        "upper": {"from": (692, 905), "to": (850, 1135), "out": (60, 54), "half": (64, 64)},
        "rest": {"from": (850, 1135), "to": (640, 1085), "out": (58, 36), "half": (76, 78), "wrist": 122, "knuckles": 176},
        "open": {"from": (627, 1000), "to": (627, 653), "out": (62, 10), "half": (114, 80), "wrist": 174, "knuckles": 270, "scale": 0.7, "elbow": (621, 1153)},
        "arm": [("ink", [(739, 1040), (731, 1024), (723, 1007), (715, 989), (707, 971), (701, 957)]), ("free", [(694, 944), (686, 928), (679, 912), (674, 896), (671, 880), (668, 866), (690, 882), (720, 902), (760, 928), (930, 1060), (930, 1160)])],
        "fore": [
            ("ink", [(790, 1188), (778, 1182), (765, 1175), (750, 1165), (736, 1153), (725, 1141)]),
            ("ink", [(712, 1151), (701, 1160), (690, 1166), (678, 1166), (668, 1160), (663, 1151)]),
            ("ink", [(652, 1153), (641, 1149), (633, 1140), (629, 1130), (628, 1122)]),
            ("ink", [(619, 1118), (612, 1109), (609, 1095), (613, 1077), (624, 1059), (640, 1045), (660, 1036), (680, 1032), (700, 1030.5), (720, 1033), (740, 1039), (760, 1048), (780, 1058), (800, 1066.5), (820, 1074), (840, 1083), (856, 1092), (870, 1103), (880, 1113)]),
            ("free", [(886, 1121), (892, 1130), (930, 1140), (930, 1230), (830, 1230), (812, 1206)]),
        ],
        # The painted upper arm onto the plate's: from -> to (it lies there already).
        "fit": [((0, 0), (0, 0)), ((100, 0), (100, 0)), ((0, 100), (0, 100))],
        # The body behind: where its edges have to lie, y -> x (the belly's, and the back's).
        "belly": [(850, 638), (890, 641), (930, 651), (970, 663), (1010, 673), (1030, 679), (1130, 703), (1170, 713), (1210, 723), (1250, 732)],
        "back": [(860, 667), (880, 672), (900, 679), (930, 690), (957, 701), (989, 715), (1024, 731), (1040, 739), (1080, 754), (1130, 772), (1182, 788), (1210, 801), (1253, 822)],
        "lit": (150, 90, "green"),
        # Her other arm comes out from behind the narrow green side of the body.
        "other": {
            "under": True,
            "upper": {"from": (504, 953), "to": (359, 1128), "out": (56, 54), "half": (58, 58)},
            "rest": {"from": (359, 1128), "to": (500, 1110), "out": (64, 14), "half": (92, 78), "wrist": 56, "knuckles": 92},
            "open": {"from": (627, 1000), "to": (627, 653), "out": (62, 10), "half": (80, 114), "wrist": 174, "knuckles": 270, "scale": 0.7, "elbow": (633, 1153)},
            "arm": [("free", [(290, 1090), (290, 1040), (440, 890), (474, 890), (474, 910), (472.5, 925), (470, 940), (467.5, 957), (464.5, 972), (460, 987), (454.5, 1001), (450, 1015), (446, 1030), (443, 1042), (420, 1080), (350, 1090)])],
            "fore": [
                ("free", [(407.5, 1163), (404, 1171), (400, 1180), (390, 1200), (280, 1200), (280, 1060), (334, 1071)]),
                ("ink", [(341, 1069), (352, 1062), (368, 1053), (385, 1045), (402, 1040), (420, 1037), (438, 1037), (455, 1040), (470, 1047), (482, 1056), (493, 1069), (502, 1085), (506, 1100), (504, 1114), (497, 1123), (488, 1127)]),
                ("ink", [(485, 1134), (478, 1146), (467, 1153), (456, 1152)]),
                ("ink", [(449, 1158), (441, 1168), (430, 1172), (419, 1169), (411, 1164)]),
            ],
            "fit": [((435, 930), (453, 930)), ((347, 1070), (338, 1070)), ((479, 1055.3), (477.4, 1067.3))],
            "shift": [(890, 480, 0, 490, 0), (920, 471, 2, 488, 0), (950, 463, 6, 486, 0), (985, 452.5, 7.5, 479, 0), (1000, 447, 8, 476, -2.5), (1015, 442.5, 8, 471, -4.5), (1035, 436.5, 8, 463, -9), (1060, 430, 8, 455, -8), (1100, 419, 6, 446, -5), (1130, 412, 3.5, 439, -2), (1160, 405, 1, 432, 0), (1180, 400, 0, 427, 0)],
            "lit": (150, 90, "green"),
            "grows": (-36, 6, 40),
            "mouth": {
                "lip": [(449, 879), (460, 858), (470, 846), (482, 835), (495, 826), (510, 819.5), (525, 816), (540, 814.5), (555, 812.5), (570, 809), (585, 803), (597, 795), (604, 789), (616, 793), (628, 800)],
                "jaw": [(437, 872), (452, 838), (480, 812), (540, 790), (600, 768), (650, 762), (662, 800), (646, 856), (604, 908), (540, 934), (490, 934), (467, 912), (446, 882)],
                "inner": [(449, 880), (461, 866), (467, 880), (475, 896), (482, 905), (490, 908), (500, 907), (515, 902), (530, 894), (545, 883), (560, 869), (575, 851), (588, 828), (597, 806), (604, 791), (616, 794), (628, 801)],
                "speaks": 0.45,
            },
        },
    },
    # `under`: her upper arm comes out from behind the belly and the strap, whose edges are the body's.
    "mazu": {
        "under": True,
        "upper": {"from": (928, 742), "to": (1050, 950), "out": (36, 50), "half": (46, 50)},
        "rest": {"from": (1050, 950), "to": (905, 1040), "out": (56, 50), "half": (118, 128), "wrist": 40, "knuckles": 96},
        "open": {"from": (627, 1000), "to": (627, 624), "out": (54, 18), "half": (112, 108), "wrist": 214, "knuckles": 312, "scale": 0.385, "elbow": (603, 1070)},
        "arm": [("free", [(996, 947), (987, 920), (982.5, 903), (982, 895), (975.5, 860), (970.5, 830), (964.5, 800), (959.5, 780), (955.5, 760), (951.5, 745), (948, 740), (953, 728), (957, 718), (966, 712), (1110, 880), (1110, 965), (1000, 965)])],
        "fore": [
            ("ink", [(991, 1112), (982, 1120), (968, 1126), (952, 1123), (938, 1113), (930, 1100)]),
            ("ink", [(925, 1090), (907, 1097), (890, 1091), (878, 1080), (873, 1065)]),
            ("ink", [(868, 1053), (855, 1050), (842, 1040), (839, 1025), (845, 1010), (860, 992), (880, 972), (905, 952), (930, 942), (960, 940), (984, 943)]),
            ("free", [(990, 939), (998, 944)]),
            ("ink", [(1004, 945), (1015, 932), (1030, 921), (1048, 918), (1065, 920), (1078, 928)]),
            ("free", [(1110, 935), (1110, 1000), (1075, 1040), (1052, 1060), (1020, 1100), (1003, 1111)]),
        ],
        "fit": [((947, 800), (928, 742)), ((1057, 1040), (1050, 950)), ((983.4, 783.3), (950.3, 728.9)), ((1107, 1017), (1080.6, 932))],
        "belly": [(745, 946), (760, 950), (780, 954), (800, 959), (830, 965), (860, 970), (895, 977), (920, 981), (940, 983), (1000, 988), (1040, 990), (1080, 988), (1100, 985.5), (1120, 982), (1140, 977), (1160, 973), (1200, 965), (1252, 952)],
        "back": [(745, 950), (760, 954), (780, 958), (800, 963), (830, 969), (860, 974), (895, 981), (920, 985), (940, 987), (1000, 992.5), (1040, 995), (1080, 995.5), (1100, 996.5), (1120, 998.5), (1140, 1001), (1160, 1004), (1200, 1008), (1252, 1012)],
        "lit": (150, 90, "orange"),
        # Her other arm lies on the body and is grown to it at the shoulder.
        "other": {
            "upper": {"from": (448, 772), "to": (367, 942), "out": (44, 48), "half": (50, 50)},
            "rest": {"from": (367, 942), "to": (612, 997), "out": (52, 122), "half": (92, 120), "wrist": 112, "knuckles": 196},
            "open": {"from": (627, 1000), "to": (627, 624), "out": (54, 18), "half": (108, 112), "wrist": 214, "knuckles": 312, "scale": 0.385, "elbow": (629, 1070)},
            "arm": [
                ("line", [(326.5, 934), (330.7, 921), (335.7, 910), (342, 897.5), (348, 886), (355.5, 870), (367, 848), (380, 826), (393, 803), (406, 782), (416, 767), (424, 757), (433, 746)]),
                ("free", [(440, 730), (478, 730), (490, 770), (478, 796)]),
                ("line", [(476, 802), (467, 818), (455, 838), (444, 856), (434, 874), (424, 892), (417.5, 906)]),
                ("free", [(410, 940), (340, 950)]),
            ],
            "fore": [
                ("free", [(324, 938), (330, 924), (372, 903)]),
                ("line", [(387, 901), (394.5, 900.7), (402, 902), (409.5, 904.4), (418, 908), (432, 912.7), (449.5, 920.6), (468, 927), (487, 932), (499.5, 934.7), (517, 935.5), (538.7, 934), (560, 930.5), (582, 927), (604, 924), (625.6, 923.5), (647, 925.6), (669, 932.6), (686.5, 943.5), (702, 957.6), (715, 976), (722, 1000), (717, 1018.5), (708, 1028), (697.4, 1035), (688.7, 1036.5), (685, 1036)]),
                ("line", [(684, 1043.5), (683, 1056.5), (678, 1069.6), (669, 1079), (658, 1085), (647, 1085), (638.7, 1080.5), (636, 1077.5)]),
                ("line", [(634, 1080), (633, 1087), (625.6, 1097), (615, 1104), (602, 1106), (588.7, 1103), (578, 1097), (567, 1085), (558, 1074), (550.6, 1065.6), (538.7, 1058.7), (525.6, 1048), (517, 1037), (508, 1024), (499.6, 1013), (488.7, 1002), (483, 997.5)]),
                ("line", [(481, 996.8), (467, 996), (452, 995.8), (437, 995), (422, 994), (404.5, 992), (389.5, 989.7), (374.5, 986), (362, 982.7), (349.5, 977), (339.5, 971), (333, 965.6), (329, 959), (326, 951), (325.5, 941)]),
            ],
            "joint": [(316, 890), (366, 890), (374, 905), (377, 945), (372, 996), (316, 996)],
            "round": 44,
            # The skin between the arm and the belly is the painted-in body's too: a freckle is never two halves.
            "beside": [(470, 793), (484, 796), (500, 799), (512, 811), (522, 822), (562, 822), (560, 860), (545, 920), (530, 950), (400, 950), (415, 900)],
            "shift": [(800, 559, 0, 620, 0), (820, 554, 2, 615, 0), (840, 549, 3, 610, 0), (860, 543, 6, 605, 0), (880, 537, 7, 600, 0), (900, 531, 9, 594, 0), (930, 521, 9, 585, 0), (950, 514, 5, 578, 0), (975, 505, 1, 570, 0), (1000, 497, 0, 560, 0)],
            "root": (-22, 16),
            "fit": [((350, 850), (365, 850)), ((329, 895), (340.5, 895)), ((372, 805), (390, 805)), ((443, 850), (450, 850)), ((420, 895), (425, 895)), ((466, 805), (476, 805))],
            "lit": (150, 90, "orange"),
            "grows": (-36, 6, 40),
            "mouth": {
                "inner": [(516, 466), (531, 480), (545, 497), (560, 515), (580, 533), (600, 552), (625, 572), (650, 588), (680, 601), (710, 610), (740, 614.5), (770, 615.5), (800, 613.5), (830, 607), (860, 596), (885, 580), (905, 561), (922, 540), (935, 519), (946, 499), (951, 484)],
                "speaks": 0.4,
            },
        },
    },
    "bill": {
        "under": True,
        "cap": 45,
        "upper": {"from": (768, 1011), "to": (886, 1162), "out": (46, 50), "half": (48, 48)},
        "rest": {"from": (886, 1162), "to": (805, 1110), "out": (60, 62), "half": (92, 76), "wrist": 24, "knuckles": 66},
        "open": {"from": (627, 1000), "to": (627, 624), "out": (52, 20), "half": (106, 104), "wrist": 214, "knuckles": 300, "short": 0.42, "scale": 0.4, "elbow": (608, 1078)},
        "arm": [("free", [(786, 1064), (785, 1055), (776, 1030), (766, 1000), (759, 970), (752, 940), (750, 928), (749, 919), (762, 919), (800, 965), (900, 1080), (950, 1140), (950, 1200), (880, 1200), (800, 1100)])],
        "fore": [
            ("ink", [(829, 1176), (820, 1177), (808, 1174), (797, 1164), (791, 1150)]),
            ("ink", [(790, 1145), (777, 1149), (763, 1144), (754, 1131), (752, 1112), (757, 1093), (770, 1076), (787, 1063), (800, 1058), (812, 1056), (826, 1058), (842, 1065), (858, 1074), (872, 1085), (883, 1099), (890, 1115), (893, 1130)]),
            ("ink", [(895, 1131), (905, 1138), (915, 1149), (921, 1160)]),
            ("free", [(927, 1166), (945, 1170), (965, 1185), (950, 1235), (880, 1235), (845, 1206), (835, 1187)]),
        ],
        "fit": [((770, 990), (768, 1011)), ((880, 1145), (886, 1162)), ((805.9, 964.5), (799.5, 985.9)), ((920.8, 1116), (918.7, 1136))],
        "belly": [(866, 735.5), (882, 738.5), (900, 743), (940, 749), (970, 756), (1000, 763), (1030, 773), (1055, 782), (1080, 790.5), (1100, 796.5), (1120, 802), (1150, 809.5), (1185, 816), (1220, 824), (1252, 828)],
        "back": [(866, 738.5), (882, 741.5), (900, 746), (920, 749.5), (960, 758.5), (1000, 771), (1030, 783.5), (1060, 796), (1090, 806.5), (1120, 816), (1150, 826), (1190, 838), (1200, 842), (1220, 849), (1252, 858)],
        "lit": (60, 20, "grey"),
        # The other arm, for a cheer: it lies on the body and its shoulder is grown to it (`root`: from here to here along it the skin
        # comes in), so it turns whole. `back`: the outline it shares with the back, which stays on the body when it goes.
        # `belly`: how far the painted-in body's belly edge is off the plate's, y -> px.
        "other": {
            "upper": {"from": (580, 1003), "to": (489, 1186), "out": (26, 50), "half": (48, 62)},
            "rest": {"from": (489, 1186), "to": (700, 1112), "out": (52, 26), "half": (62, 84), "wrist": 108, "knuckles": 150},
            "open": {"from": (627, 1000), "to": (627, 624), "out": (52, 20), "half": (104, 106), "wrist": 214, "knuckles": 300, "short": 0.6, "scale": 0.4, "elbow": (636, 1078)},
            "back": [(558, 960), (545, 978), (532, 997), (520, 1015), (505, 1039), (492, 1060), (481, 1082), (470, 1108), (462, 1127), (455, 1147), (449, 1166), (446, 1176)],
            # Further down the elbow hides it.
            "below": [(1190, 441), (1214, 436), (1236, 428), (1254, 421)],
            # The skin between the arm and the belly is the painted-in body's too: a freckle is never two halves.
            "beside": [(584, 1034), (600, 1046), (604, 1060), (608, 1078), (606, 1096), (596, 1108), (560, 1130), (548, 1120)],
            "arm": [
                ("free", [(446, 1186)]),
                ("back", None),
                ("free", [(576, 956), (574, 985), (576, 1008), (581, 1024)]),
                ("ink", [(583.5, 1035), (583, 1050), (581, 1065), (576, 1080), (570, 1092), (562, 1105), (555, 1117), (547, 1129)]),
                ("free", [(560, 1140), (540, 1190), (489, 1210)]),
            ],
            "fore": [
                ("free", [(447, 1177), (466, 1173)]),
                ("ink", [(491, 1167.5), (510, 1152), (530, 1139.5), (547.5, 1129), (565, 1117.5), (582.5, 1104), (600, 1091), (617.5, 1081), (635, 1072.5), (652.5, 1065), (667.5, 1062), (682.5, 1064.5), (695, 1072.5), (706, 1085), (714, 1100), (716.7, 1115), (714.5, 1130), (707.5, 1142.5), (696, 1151), (685, 1154)]),
                ("ink", [(679.5, 1160), (675, 1172.5), (666, 1182.5), (655, 1188), (644, 1190), (632.5, 1187), (622.5, 1180), (616, 1170)]),
                ("ink", [(607.5, 1171), (600, 1172), (592, 1171), (582.5, 1179), (570, 1190), (555, 1202.5), (537.5, 1215), (517.5, 1225), (500, 1231), (487.5, 1232.5), (472.5, 1230), (460, 1224), (450, 1214), (444.5, 1202.5), (443, 1190)]),
            ],
            # No line parts the elbow from the forearm here: the plate's skin goes on under it.
            "elbow": [(438, 1160), (494, 1160), (506, 1176), (512, 1206), (508, 1240), (438, 1240)],
            "fold": (493, 1166, 21),
            "root": (-14, 10),
            "fit": [((485, 1197), (486, 1188)), ((537, 1085), (525, 1084)), ((522, 1214), (521.5, 1203.5))],
            "belly": [(1000, 0), (1040, 2), (1254, 2)],
            # On this sheet either forearm comes out of the upper arm's skin: no line across the elbow.
            "grows": (-36, 6),
            "tint": (0, 0, -2),
            # x, y, half width, half length (the forearm is drawn at 0.6 of its length), turn, strength.
            "spots": {"like": (505, 1096), "at": [(619, 972, 8, 22, 8, 0.5), (597, 966, 6.5, 19, 4, 0.55), (596, 918, 6.5, 20, 3, 0.5), (622, 922, 7, 19, 8, 0.34), (648, 948, 8, 21, 8, 0.2), (600, 877, 5.5, 14, 3, 0.36), (628, 872, 5.5, 14, 8, 0.2), (602, 842, 4.5, 11, 3, 0.22), (647, 893, 6, 15, 8, 0.13), (613, 812, 3.5, 9, 3, 0.12)]},
            # The laugh: `inner` is the lower lip, down to which it opens; below that the jaw comes down as it is. `speaks`: how much of it is an open mouth in speech.
            "mouth": {"file": "other-laugh", "bottom": 640, "jaw": [(640, 500), (790, 500), (782, 535), (770, 562), (752, 597), (733, 620), (711, 629), (700, 634), (674, 642), (649, 624), (631, 587), (627, 545)], "inner": [(653, 516), (657, 533), (661, 553), (668, 573), (678, 590), (691, 601), (704, 604.5), (717, 600), (728, 587), (739, 566), (750, 546), (765, 538)], "speaks": 0.45},
        },
    },
}
MOUTHS = {
    # The upper lip from left to right, and how far down the open jaw reaches.
    "rocky": {"lip": [(531, 672), (560, 690), (600, 700), (650, 700), (700, 684), (742, 655)], "bottom": 772, "jaw": [(520, 660), (745, 640), (748, 655), (722, 692), (706, 725), (690, 752), (668, 774), (625, 774), (600, 752), (560, 752)]},
    # `ajar`: how far open it is at its least: the lower beak then lies on the closed one.
    "tiny": {"lip": [(449, 862), (459, 842), (480, 822), (510, 805.5), (550, 797), (590, 790), (612, 780), (628, 773), (640, 775)], "bottom": 926, "jaw": [(437, 872), (452, 838), (480, 812), (540, 790), (600, 768), (650, 762), (662, 800), (646, 856), (604, 908), (540, 934), (466, 934)], "ajar": 0.62},
    "mazu": {"lip": [(516, 465), (530, 471), (550, 482), (580, 497), (610, 509), (650, 522), (700, 533), (750, 538), (800, 539), (850, 534), (890, 525), (920, 514), (940, 501), (951, 483)], "bottom": 690, "jaw": [(503, 455), (960, 455), (960, 505), (946, 562), (912, 622), (862, 667), (792, 690), (718, 688), (638, 662), (576, 612), (530, 540), (506, 490)]},
    "bill": {"lip": [(653, 514), (665, 525), (677, 532), (690, 538), (702, 542), (715, 544.5), (728, 545.5), (740, 545), (753, 541.5), (765, 537)], "bottom": 572, "jaw": [(648, 505), (780, 505), (772, 540), (762, 554), (742, 566), (704, 568), (672, 550)]},
}

# Both forearms with the palms together, painted where they lie (greeting/<id>/palms/pair.png, twice the size). `at`: where that picture lies;
# `line`: where the palms touch, from the fingertips down (`laced`: the way between the fingers of both, where they are). `arm`, `other`: as the hands above; `bent`: how far the hand is bent at the wrist (degrees);
# `joint`, where the elbow does not simply lie over the upper arm: the skin of the bend, inside its outline (from palms/on.png, the same painted on her body with both upper arms).
PALMS = {
    "bill": {
        "at": (390, 627), "line": [(705.5, 827), (705.5, 867), (705.5, 922), (704.5, 957), (703, 992), (703, 1077)],
        "arm": {"from": (836.7, 1125.1), "to": (642, 893), "out": (57, 16), "half": (48, 48), "wrist": 161, "bent": 36, "short": 0.65, "unfolds": 0.14},
        "other": {"from": (556.1, 1125.9), "to": (751.5, 893), "out": (56, 16), "half": (48, 48), "wrist": 162, "bent": -36, "short": 0.65, "unfolds": 0.3},
    },
    "tiny": {
        # Her fingers are laced: each hand keeps its own three claws.
        "at": (265, 627), "line": [(582, 897), (582, 947), (582, 997), (575, 1017), (575, 1077)],
        "laced": [(603, 897), (602.5, 920), (599, 922), (590, 922), (580, 924), (571, 928), (565, 932), (575, 933), (585, 936), (593, 941), (599, 946), (602.5, 948.5), (592.5, 949), (582.5, 951), (572.5, 955), (565, 960), (561.5, 962), (571, 963), (581, 965), (590, 969), (597, 974.5), (601.5, 979), (592.5, 980.5), (582.5, 983), (572.5, 987), (566, 993), (562.5, 1000), (565, 1004), (571, 1006), (575, 1008), (575, 1022), (575, 1077)],
        "arm": {"from": (723.8, 1113.6), "to": (532.8, 941.7), "out": (66, 20), "half": (62, 62), "wrist": 153, "bent": 30, "short": 0.7, "unfolds": 0.3},
        "other": {"from": (425.7, 1109.6), "to": (612.2, 941.7), "out": (72, 20), "half": (62, 62), "wrist": 147, "bent": -30, "short": 0.7, "unfolds": 0.3},
    },
    "mazu": {
        "at": (425, 500), "line": [(770, 600), (770.2, 640), (770.2, 700), (770, 760), (769.5, 800), (769, 1000)],
        "arm": {"from": (995, 921), "to": (702.4, 671.1), "out": (60, 24), "half": (70, 66), "wrist": 218, "bent": 40, "short": 0.7, "unfolds": 1, "joint": [("ink", [(992.5, 831), (996.5, 840), (1003.5, 852.5), (1010, 865), (1017, 876), (1025, 888), (1031, 898.5), (1035, 910), (1038.5, 920), (1040.5, 931), (1039, 942.5)]), ("free", [(1032.5, 942.5), (1020, 930), (1012.5, 910), (1007.5, 895), (1000, 882.5), (995, 872.5), (986, 859), (977, 848.5), (974, 832.5)])], "grows": (50, 78)},
        "other": {"from": (542.5, 927.5), "to": (835.1, 677.6), "out": (56, 24), "half": (72, 70), "wrist": 218, "bent": -40, "short": 0.7, "unfolds": 0.75, "joint": [("ink", [(520, 960), (512.5, 952.5), (505, 944), (497.5, 931), (490, 918), (482.5, 904), (475, 890), (467.5, 875.5), (460, 861), (452.5, 845)]), ("free", [(455, 835), (515, 820), (519, 830), (530, 850), (544, 874), (536, 884), (528, 896), (527.5, 910), (530, 932), (525, 950)])], "grows": (45, 72)},
    },
    "rocky": {
        "at": (340, 627), "line": [(655.2, 817.0), (655.2, 867.0), (655.5, 897.0), (655.5, 937.0), (655.2, 977.0), (655.2, 1077.0)],
        "arm": {"from": (490.0, 1131.0), "to": (741.8, 887.9), "out": (40, 24), "half": (44, 44), "wrist": 196, "bent": -46, "short": 0.65, "unfolds": 0.3},
        "other": {"from": (813.0, 1133.0), "to": (561.2, 889.9), "out": (40, 24), "half": (44, 44), "wrist": 196, "bent": 46, "short": 0.65, "unfolds": 0.3},
    },
}

# Who speaks with a jaw of his own (Giganto): where it turns, from where to where (x) it goes with that turn, more and
# more, and the upper teeth that lie over it, clockwise.
JAWS = {
    "giganto": {
        "at": (545, 600), "back": (505, 675),
        "fangs": [
            [(703.5, 577.6), (707.6, 567.1), (714.1, 561.2), (721.2, 558.8), (727.1, 564.1), (732.9, 574.1), (735.9, 583.5), (730, 596.5), (721.2, 609.4), (712.4, 616.5), (705.3, 615.3), (701.2, 605.3), (700.6, 590.6)],
            [(760, 608.2), (761.2, 601.2), (774.1, 603.5), (785.9, 609.4), (794.7, 615.3), (785.9, 627.1), (775.9, 637.6), (769.4, 640), (764.1, 632.9), (761.8, 620)],
            [(885.9, 667.1), (888.8, 660), (900.6, 660), (915.3, 664.7), (930, 672.9), (931.8, 678.8), (924.1, 691.8), (912.4, 703.5), (897.6, 714.1), (882.9, 720), (877.6, 717.6), (878.8, 702.4), (882.4, 684.7)],
            [(1151.2, 712.9), (1162.4, 705.3), (1174.1, 696.5), (1182.9, 685.9), (1188.2, 681.8), (1192.4, 687.6), (1191.8, 702.4), (1185.9, 717.1), (1175.3, 730.6), (1165.3, 735.3), (1155.3, 732.9), (1149.4, 722.9)],
        ],
    },
}


# Whose skin it is, not the claws' or the belly's.
SKIN = {
    "green": lambda c: c[..., 1] > c[..., 0], "orange": lambda c: c[..., 2] < c[..., 0] * 0.5, "red": lambda c: c[..., 1] < c[..., 0] * 0.55,
    "grey": lambda c: c[..., 2] > c[..., 0],
    # The same grey without what is nearly violet in the shade: a hue of 180 to 215 degrees, as greeting.spec.ts looks at it.
    "slate": lambda c: (c[..., 2] >= c[..., 1]) & (c[..., 1] - c[..., 0] >= 0.417 * (c[..., 2] - c[..., 0]))}
# The belly, against the back beside it.
CREAM = {"green": lambda c: (c[..., 0] > c[..., 1] * 1.1) & (c[..., 0] > 150), "orange": lambda c: (c[..., 2] > 110) & (c[..., 0] > 150), "red": lambda c: (c[..., 1] > c[..., 0] * 0.7) & (c[..., 0] > 150), "grey": lambda c: (c[..., 0] > 140) & (c[..., 0] > c[..., 2] * 1.2)}


def _curve(points: list[tuple[float, float]], k: int = 8) -> list[tuple[float, float]]:
    """A smooth line through the points (Catmull-Rom)."""
    p = [points[0], *points, points[-1]]
    out = []
    for a, b, c, d in zip(p, p[1:], p[2:], p[3:]):
        for i in range(k):
            t = i / k
            out.append(tuple(0.5 * (2 * b[j] + (c[j] - a[j]) * t + (2 * a[j] - 5 * b[j] + 4 * c[j] - d[j]) * t * t + (3 * b[j] - a[j] - 3 * c[j] + d[j]) * t**3) for j in (0, 1)))
    return [*out, points[-1]]


def _fill(points: list[tuple[float, float]], size: tuple[int, int]) -> np.ndarray:
    im = Image.new("L", (size[0] * 4, size[1] * 4), 0)
    ImageDraw.Draw(im).polygon([(x * 4 + 2, y * 4 + 2) for x, y in points], fill=255)
    return np.array(im.resize(size, Image.BOX)).astype(np.float32) / 255


def _soft(m: np.ndarray, grow: int, blur: float) -> np.ndarray:
    im = Image.fromarray(np.clip(m * 255, 0, 255).astype(np.uint8))
    # In small steps: the same square, much sooner.
    left = abs(grow)
    while left:
        k = min(left, 4)
        im = im.filter(ImageFilter.MaxFilter(k * 2 + 1) if grow > 0 else ImageFilter.MinFilter(k * 2 + 1))
        left -= k
    return np.array(im.filter(ImageFilter.GaussianBlur(blur))).astype(np.float32) / 255


def _with(px: np.ndarray, alpha: np.ndarray) -> np.ndarray:
    return np.dstack([px[..., :3], px[..., 3] * alpha])


def _mix(under: np.ndarray, top: np.ndarray, m: np.ndarray) -> np.ndarray:
    """From one picture to another, on premultiplied colour."""
    a = under[..., 3] * (1 - m) + top[..., 3] * m
    rgb = under[..., :3] * (under[..., 3] * (1 - m))[..., None] + top[..., :3] * (top[..., 3] * m)[..., None]
    return np.dstack([rgb / np.maximum(a, 1e-3)[..., None], a])


def _along(piece: dict, xx: np.ndarray, yy: np.ndarray) -> tuple[np.ndarray, np.ndarray, float]:
    (x0, y0), (x1, y1) = piece["from"], piece["to"]
    L = float(np.hypot(x1 - x0, y1 - y0))
    c, s = (x1 - x0) / L, (y1 - y0) / L
    return (xx - x0) * c + (yy - y0) * s, -(xx - x0) * s + (yy - y0) * c, L


def _tube(P: np.ndarray, spec: dict) -> tuple[np.ndarray, np.ndarray, np.ndarray]:
    """The whole upper arm as a tube with a round end: its clean stretch carried on under the forearm, between the
    edges the plate shows. Also: how far along each pixel lies, and how far from the skin's edge."""
    H, W = P.shape[:2]
    yy, xx = np.mgrid[0:H, 0:W].astype(np.float32)
    piece = spec["upper"]
    t, n, L = _along(piece, xx, yy)
    pm = np.dstack([P[..., :3] * P[..., 3:] / 255, P[..., 3]])
    (x0, y0), (x1, y1) = piece["from"], piece["to"]
    c, s = (x1 - x0) / L, (y1 - y0) / L

    def sample(ts: np.ndarray, ns: np.ndarray) -> np.ndarray:
        px, py = x0 + c * ts - s * ns, y0 + s * ts + c * ns
        j, k = px.astype(int), py.astype(int)
        u, v = (px - j)[..., None], (py - k)[..., None]
        return (pm[k, j] * (1 - u) + pm[k, j + 1] * u) * (1 - v) + (pm[k + 1, j] * (1 - u) + pm[k + 1, j + 1] * u) * v

    # Its edges (n), px by px while they are seen; then straight on.
    steps = np.arange(0, 45, 0.25)
    edge = lambda t0, way: way * steps[np.argmax(sample(np.full(len(steps), float(t0)), way * steps)[:, 3] < 128)]
    seen = np.arange(*(int(v * L) for v in spec["skin"]))
    lo_fit = np.polyfit(seen[-50:], [edge(q, -1) for q in seen[-50:]], 1)
    far = np.arange(seen[0], int(L * 0.88))
    hi = np.array([edge(q, 1) for q in far])
    lo = np.array([edge(q, -1) if q <= seen[-1] else np.polyval(lo_fit, q) for q in far])
    mid, half = (np.interp(np.minimum(t, far[-1]), far, v) for v in ((hi + lo) / 2, (hi - lo) / 2))
    # The skin across it, averaged along the clean stretch: 0 is the middle, 1 the edge.
    at_ = np.linspace(-1.15, 1.15, 161)
    prof = np.mean([sample(np.full(len(at_), float(q)), (hi[i] + lo[i]) / 2 + at_ * (hi[i] - lo[i]) / 2) for i, q in enumerate(seen)], axis=0)
    prof[np.abs(at_) > 1.08] = 0
    skin = lambda d: np.stack([np.interp(d, at_, prof[:, i]) for i in range(4)], axis=-1)
    d = (n - mid) / half
    past = np.maximum(t - L, 0) / half
    rho = np.hypot(past, d)
    side = (0.5 + 0.5 * d / np.maximum(rho, 1e-3))[..., None]
    out = np.where((past > 0)[..., None], skin(-rho) * (1 - side) + skin(rho) * side, skin(d))
    return np.dstack([out[..., :3] * 255 / np.maximum(out[..., 3:], 1e-3), out[..., 3]]), t, (1 - rho) * half


def pieces(cid: str, plate: np.ndarray, src_root: str) -> tuple[dict[str, np.ndarray], np.ndarray, dict]:
    """The arm's layers, the body without it, and the arm's rig (source px)."""
    spec = ARMS[cid]
    folder = os.path.join(src_root, "greeting", cid)
    load = lambda n: _floor_alpha(np.array(Image.open(os.path.join(folder, f"{n}.png")).convert("RGBA"))).astype(np.float32)
    H, W = plate.shape[:2]
    _, xx = np.mgrid[0:H, 0:W].astype(np.float32)
    over, hand, seam = _curve(spec["over"]), _curve(spec["hand"]), _curve(spec["seam"])
    # Beyond the plate's own edge the polygons run free, below and to the left of everything.
    fore = _fill([*over, *hand, (470, 1230), (300, 1230), (300, 1172)], (W, H))
    arm = _fill([(560, 890), *seam, *reversed(over), (300, 1172), (300, 1000)], (W, H))
    # The hand's own edge against the cream belly (the painted light round it stays behind).
    b = plate[..., 2]
    on_belly = np.clip((xx - 540) / 8, 0, 1)
    fore = fore * (1 - on_belly * np.clip((b - 135) / 40, 0, 1))
    rest = _with(plate, fore)
    # Under the forearm the upper arm goes on; what is seen of it stays the plate's.
    L = float(np.hypot(*np.subtract(spec["upper"]["to"], spec["upper"]["from"])))
    tube, t, deep = _tube(plate, spec)
    end = tube.copy()
    end[..., 3] *= t > spec["skin"][1] * L
    # Not the forearm's own outline, which the plate paints on it.
    upper = _mix(end, plate, arm * (1 - _soft(fore, 6, 1.5) * np.clip((t - spec["skin"][1] * L) / 6, 0, 1)))
    # Its skin without the outline, over the elbow: soft at both ends.
    core = _with(tube, np.clip((deep - spec["outline"]) / 3, 0, 1) * np.clip((t - (L - 62)) / 24, 0, 1) * np.clip((L + 6 - t) / 12, 0, 1))
    body = _mix(plate, load("armless"), _soft(_fill(spec["side"], (W, H)), 0, 5))
    out = {"arm-upper": upper, "arm-core": core, "arm-rest": rest}
    rig = {"upper": spec["upper"], "core": {"from": tuple(spec["upper"]["from"][i] + (spec["upper"]["to"][i] - spec["upper"]["from"][i]) * (1 - 64 / L) for i in (0, 1)), "to": spec["upper"]["to"], "out": (0, 8), "half": (28, 28)}, "hands": {"rest": spec["rest"]}}
    for name in ("open", "scratch"):
        if os.path.exists(os.path.join(folder, f"{name}.png")):
            out[f"arm-{name}"] = load(name)
            rig["hands"][name] = spec[name]
    return out, body, rig


def _outline(parts: list, plate: np.ndarray) -> list[tuple[float, float]]:
    return [q for kind, points in parts for q in (_snap(_curve(points), plate) if kind == "ink" else _beside(_curve(points), 1.3) if kind == "line" else points)]


def _beside(points: list[tuple[float, float]], by: float) -> list[tuple[float, float]]:
    """A line moved so far to its outer side."""
    d = np.gradient(np.array(points), axis=0)
    return [tuple(q) for q in np.array(points) + by * np.stack([d[:, 1], -d[:, 0]], axis=1) / np.maximum(np.hypot(d[:, 0], d[:, 1]), 1e-6)[:, None]]


def _lit(im: np.ndarray, lit: tuple[int, int]) -> np.ndarray:
    """The lit skin of a piece: the median of what is bright and has this much colour."""
    c = im[..., :3]
    return np.median(c[(im[..., 3] > 250) & (c.max(axis=-1) > lit[0]) & (c.max(axis=-1) - c.min(axis=-1) > lit[1]) & SKIN[lit[2]](c)], axis=0)


def _shade(want: np.ndarray, under: np.ndarray, m: np.ndarray) -> np.ndarray:
    """The faintest layer that turns one picture into the other."""
    pm = lambda p: np.dstack([p[..., :3] * p[..., 3:] / 255, p[..., 3]])
    w, u = pm(want), pm(under)
    a = np.where(u > w, 1 - w / np.maximum(u, 1e-3), (w - u) / np.maximum(255 - u, 1e-3)).max(axis=-1)
    # Nothing can take away what lies outside the picture: there it is left alone.
    a = np.clip(a, 0, 1) * (np.abs(w - u).max(axis=-1) > 3) * (w[..., 3] >= u[..., 3] - 12) * (w[..., 3] / 255)
    rgb = (w - u * (1 - a)[..., None])[..., :3] / np.maximum(a, 1e-3)[..., None]
    return np.dstack([np.clip(rgb, 0, 255), a * m * 255])


def _fitted(im: np.ndarray, pairs: list) -> np.ndarray:
    """A painted piece moved, turned and stretched a little so that its outline lies on the plate's."""
    to = np.array([[*b, 1] for _, b in pairs], np.float64)
    back = np.linalg.lstsq(to, np.array([a for a, _ in pairs], np.float64), rcond=None)[0]
    left = np.abs(to @ back - np.array([a for a, _ in pairs])).max()
    print(f"  the painted upper arm onto the plate's: at most {left:.1f} px off")
    pil = Image.fromarray(np.clip(im, 0, 255).astype(np.uint8)).convert("RGBa")
    (a, d), (b, e), (c, f) = back
    return np.array(pil.transform(pil.size, Image.AFFINE, (a, b, c + 0.5 * (a + b - 1), d, e, f + 0.5 * (d + e - 1)), Image.BICUBIC).convert("RGBA")).astype(np.float32)


def _straightened(body: np.ndarray, spec: dict) -> np.ndarray:
    """The painted-in body with the belly's edge and the back's where the plate has them: every row stretched between them."""
    H, W = body.shape[:2]
    rows = np.arange(H, dtype=np.float32)
    want = {k: np.interp(rows, [p[1] for p in _curve([(x, y) for y, x in spec[k]])], [p[0] for p in _curve([(x, y) for y, x in spec[k]])]) for k in ("belly", "back")}
    top, x0 = spec["belly"][0][0], int(min(x for _, x in spec["belly"])) - 40
    a, belly = body[..., 3], CREAM[spec["lit"][2]](body)
    has = {"belly": np.full(H, np.nan), "back": np.full(H, np.nan)}
    for y in range(int(top), H):
        x1 = int(want["back"][y]) + 40
        edge = np.nonzero(a[y, x0:x1] > 128)[0]
        cream = np.nonzero(belly[y, x0:x1] & (a[y, x0:x1] > 200))[0]
        if len(edge) and len(cream):
            has["belly"][y], has["back"][y] = x0 + cream.max(), x0 + edge.max()
    # A steady line: one odd row (a band's shade) does not move it.
    ok = np.isfinite(has["belly"])
    if spec.get("under"):
        # Where the back comes out from behind the belly the line has a corner: follow it.
        bell = np.exp(-0.5 * (np.arange(-24, 25) / 8.0) ** 2)
        steady = lambda v: np.convolve(np.pad(np.array([np.median(v[max(0, i - 6) : i + 7]) for i in range(H)]), 24, "edge"), bell / bell.sum(), "valid")
        fit = {k: steady(np.interp(rows, rows[ok], v[ok])) for k, v in has.items()}
    else:
        fit = {k: np.polyval(np.polyfit(rows[ok] - 1000, v[ok], 5), rows - 1000) for k, v in has.items()}
    pm = np.dstack([body[..., :3] * body[..., 3:] / 255, body[..., 3]])
    out = pm.copy()
    xs = np.arange(W, dtype=np.float32)
    for y in range(int(top), H):
        ease = min(1.0, (y - top) / 24)
        b, k = (fit[n][y] + (want[n][y] - fit[n][y]) * ease for n in ("belly", "back"))
        k = max(k, b + 1)
        src = np.interp(xs, [x0 - 40, b, k, k + 60, W], [x0 - 40, fit["belly"][y], max(fit["back"][y], fit["belly"][y] + 1), fit["back"][y] + 60, W])
        j = np.clip(np.floor(src).astype(int), 0, W - 2)
        u = (src - j)[:, None]
        out[y] = pm[y, j] * (1 - u) + pm[y, j + 1] * u
    return np.dstack([out[..., :3] * 255 / np.maximum(out[..., 3:], 1e-3), out[..., 3]])


def _hand(im: np.ndarray, p: dict, size: tuple[int, int], arm: np.ndarray, lit: tuple, grows: tuple | None) -> np.ndarray:
    """A painted forearm with its hand, at its size and place, in the colour of the arm she stands with."""
    k, (ex, ey) = p["scale"], p["elbow"]
    pil = Image.fromarray(np.clip(im, 0, 255).astype(np.uint8)).convert("RGBa")
    small = pil.resize((round(size[0] * k), round(size[1] * k)), Image.LANCZOS)
    page = Image.new("RGBa", size, (0, 0, 0, 0))
    page.paste(small, (round(p["from"][0] - ex * k), round(p["from"][1] - ey * k)))
    hand = np.array(page.convert("RGBA")).astype(np.float32)
    # (What counts as lit changes a little with every shift.)
    for _ in range(4 if grows else 1):
        hand[..., :3] = np.clip(hand[..., :3] + _lit(arm, lit) - _lit(hand, lit), 0, 255)
    if grows:
        t = np.clip((p["from"][1] - np.arange(size[1]) - grows[0]) / (grows[1] - grows[0]), 0, 1)
        hand[..., 3] *= (t * t * (3 - 2 * t))[:, None]
        if len(grows) > 2:
            # The elbow is round: what looks out behind a bent one has no corner.
            y0 = round(p["from"][1] - grows[1])
            on = np.nonzero(hand[y0, :, 3] > 128)[0]
            yy, xx = np.mgrid[y0 : size[1], 0 : size[0]].astype(np.float32)
            d = np.hypot((xx - on.mean()) / ((on[-1] - on[0]) / 2 + 1), (yy - y0) / grows[2])
            hand[y0:, :, 3] *= np.clip((1 - d) * grows[2] / 3 + 0.5, 0, 1)
    return hand


def palms(cid: str, folder: str, limbs: dict, lit: dict[str, tuple]) -> tuple[dict[str, np.ndarray], dict]:
    """The two forearms with the palms together, each in the colour of its own arm: the line where they touch is the outline of both (`meet`: points of it)."""
    spec = PALMS[cid]
    H, W = limbs["arm-upper"].shape[:2]

    def load(name: str) -> np.ndarray:
        im = Image.fromarray(np.clip(_floor_alpha(np.array(Image.open(os.path.join(folder, "palms", f"{name}.png")).convert("RGBA"))), 0, 255).astype(np.uint8)).convert("RGBa")
        page = Image.new("RGBa", (W, H), (0, 0, 0, 0))
        page.paste(im.resize((im.width // 2, im.height // 2), Image.LANCZOS), spec["at"])
        return np.array(page.convert("RGBA")).astype(np.float32)

    pair, on = load("pair"), load("on")
    yy, xx = np.mgrid[0:H, 0:W].astype(np.float32)
    line = np.interp(np.arange(H), *zip(*[(y, x) for x, y in _curve(spec["line"])]))[:, None]
    # Each has the line whole, but nothing of the other's round ends.
    touch = pair[np.arange(H), np.rint(line[:, 0]).astype(int), 3] > 200
    both = 2 * np.min([np.roll(touch, k) for k in range(-6, 7)], axis=0)[:, None]
    rows = np.nonzero(both[:, 0])[0]
    out, rig = {}, {"meet": [(float(line[y, 0]), int(y)) for y in np.linspace(rows[0], rows[-1], 5).astype(int)]}
    for own in ("arm", "other"):
        p = spec[own]
        way = 1 if p["from"][0] > line.mean() else -1
        if "laced" in spec:
            way_in, way_out = (spec["laced"][0][0], 0), (spec["laced"][-1][0], H)
            mine = _fill([way_in, *spec["laced"], way_out, (0 if way < 0 else W, H), (0 if way < 0 else W, 0)], (W, H))
            hand = _with(pair, _soft(mine, 1, 0.6))
        else:
            hand = _with(pair, np.clip((xx - line) * way + both + 0.5, 0, 1))
        if "joint" in p:
            # No line across the elbow: there it is painted as one arm, and goes over into the skin of the upper one (`grows`: from here to here from the elbow).
            (x0, y0), (x1, y1) = p["from"], ARMS[cid]["upper"]["from"] if own == "arm" else ARMS[cid]["other"]["upper"]["from"]
            s = ((xx - x0) * (x1 - x0) + (yy - y0) * (y1 - y0)) / np.hypot(x1 - x0, y1 - y0)
            up = np.clip((s - p["grows"][0]) / (p["grows"][1] - p["grows"][0]), 0, 1)
            # (Nothing of the closed end she has without it looks out beside the bend.)
            bend = np.array(_outline(p["joint"][:1], on))
            d = np.gradient(bend, axis=0)
            aside = bend + 14 * np.stack([d[:, 1], -d[:, 0]], axis=1) / np.maximum(np.hypot(d[:, 0], d[:, 1]), 1e-6)[:, None]
            hand = _with(hand, 1 - _fill([tuple(v) for v in (*bend, *aside[::-1])], (W, H)))
            hand = _mix(hand, _with(on, 1 - up * up * (3 - 2 * up)), _soft(_fill(_outline(p["joint"], on), (W, H)), 0, 0.7))
        for _ in range(4):
            hand[..., :3] = np.clip(hand[..., :3] + _lit(np.vstack([limbs[f"{own}-upper"], limbs[f"{own}-rest"]]), lit[own]) - _lit(hand, lit[own]), 0, 255)
        out[f"{own}-palm"], rig[own] = _turned(hand, {**{k: v for k, v in p.items() if k not in ("joint", "grows")}, "bent": round(float(np.radians(p["bent"])), 4)})
    return out, rig


def _turned(im: np.ndarray, piece: dict) -> tuple[np.ndarray, dict]:
    """A bent piece lies so that the box round its strip is smallest: across the page it was mostly air."""
    H, W = im.shape[:2]
    x0, y0, x1, y1 = _cell(piece)
    mx, my = (x0 + x1) / 2, (y0 + y1) / 2

    def by(deg: int) -> dict:
        c, s = np.cos(np.radians(deg)), np.sin(np.radians(deg))
        return {**piece, **{k: (float(mx + (piece[k][0] - mx) * c - (piece[k][1] - my) * s), float(my + (piece[k][0] - mx) * s + (piece[k][1] - my) * c)) for k in ("from", "to")}}

    def room(deg: int) -> float:
        a, b, c, d = _cell(by(deg))
        return (c - a) * (d - b)

    deg = min(range(-90, 90), key=room)
    (x0, y0), (x1, y1) = piece["from"], piece["to"]
    c, s = np.cos(np.radians(deg)), np.sin(np.radians(deg))
    page = Image.fromarray(np.clip(np.rint(im), 0, 255).astype(np.uint8)).convert("RGBa")
    page = page.transform((W, H), Image.AFFINE, (c, s, mx - mx * c - my * s, -s, c, my + mx * s - my * c), Image.BICUBIC)
    return np.array(page.convert("RGBA")).astype(np.float32), {**by(deg), "lay": (x0, y0, round(float(np.arctan2(y1 - y0, x1 - x0)), 4))}


def _bent(piece: dict) -> list[tuple[float, float]]:
    """The edges of a piece's strip, along its line: as `inPicture` (arm.ts)."""
    (x, y), (x1, y1) = piece["from"], piece["to"]
    L, a = float(np.hypot(x1 - x, y1 - y)), float(np.arctan2(y1 - y, x1 - x))
    at = lambda t: a + piece["bent"] * (lambda u: u * u * (3 - 2 * u))(min(1.0, max(0.0, (t - piece["wrist"] + 28) / 56)))
    pts, (x, y) = [], (x - np.cos(a) * piece["out"][0], y - np.sin(a) * piece["out"][0])
    for t in np.arange(-piece["out"][0], L + piece["out"][1] + 1):
        d = at(t)
        pts += [(x + np.sin(d) * piece["half"][0], y - np.cos(d) * piece["half"][0]), (x - np.sin(d) * piece["half"][1], y + np.cos(d) * piece["half"][1])]
        x, y = x + np.cos(d), y + np.sin(d)
    return pts


def _spots(hand: np.ndarray, spec: dict, plate: np.ndarray) -> None:
    """The upper arm's light spots run out over the forearm, smaller and fainter, as they do on the resting one: no line at the elbow."""
    x, y = spec["like"]
    pale = np.median(plate[y - 5 : y + 6, x - 3 : x + 4, :3].reshape(-1, 3), axis=0)
    H, W = hand.shape[:2]
    yy, xx = np.mgrid[0:H, 0:W].astype(np.float32)
    # Never over the outline.
    inside = _soft((hand[..., :3].max(axis=-1) > 62).astype(np.float32) * (hand[..., 3] > 0), -2, 1.2)
    for cx, cy, rx, ry, turn, a in spec["at"]:
        c, s = np.cos(np.radians(turn)), np.sin(np.radians(turn))
        u, v = ((xx - cx) * c + (yy - cy) * s) / rx, (-(xx - cx) * s + (yy - cy) * c) / ry
        d = np.hypot(u, v)
        m = np.clip((1 - d) * min(rx, ry) / 1.6 + 0.5, 0, 1) * inside * a
        # A little lighter toward the light, as the painted ones.
        lit = pale + 9 * np.clip(-u, -1, 1)[..., None]
        hand[..., :3] += (lit - hand[..., :3]) * m[..., None]


def _evened(plate: np.ndarray, like: np.ndarray, m: np.ndarray) -> np.ndarray:
    """The plate's own skin, its spots and lines, in the broad light and shade of the painted one."""
    solid = (m > 0.98) & (plate[..., 3] > 250) & (like[..., 3] > 250)
    # (Lines would drag the light about.)
    solid = (solid & (plate[..., :3].max(axis=-1) > 60) & (like[..., :3].max(axis=-1) > 60)).astype(np.float64)
    bell = np.exp(-0.5 * (np.arange(-42, 43) / 14.0) ** 2)
    line = lambda v: np.convolve(v, bell / bell.sum(), "same")
    blur = lambda a: np.apply_along_axis(line, 0, np.apply_along_axis(line, 1, a))
    out = plate.copy()
    den = np.maximum(blur(solid), 1e-3)
    for i in range(3):
        gain = np.clip((blur(like[..., i] * solid) / den + 4) / (blur(plate[..., i] * solid) / den + 4), 0.6, 2.4)
        # What is lit already stays as it is.
        out[..., i] = plate[..., i] * (1 + (gain - 1) * np.clip((215 - plate[..., :3].max(axis=-1)) / 90, 0, 1))
    out[..., :3] = np.clip(out[..., :3], 0, 255)
    return out


def _shifted(body: np.ndarray, shift: list) -> np.ndarray:
    """A painted-in body whose narrow side lies a little beside the plate's: both its edges moved there, row by row. `shift`: y, then for the outer edge and for the belly's: where it is, by how much it moves."""
    H, W = body.shape[:2]
    pm = np.dstack([body[..., :3] * body[..., 3:] / 255, body[..., 3]])
    ys, xs = [q[0] for q in shift], np.arange(W)
    for y in range(int(ys[0]), int(ys[-1]) + 1):
        edge, de, belly, db = (float(np.interp(y, ys, [q[i] for q in shift])) for i in (1, 2, 3, 4))
        way = 1 if belly > edge else -1
        at = [edge - way * 60, edge + de - way * 10, edge + de, belly + db, belly + way * 50]
        of = [edge - way * 60, edge - way * 10, edge, belly, belly + way * 50]
        src = np.interp(xs, at[::way], of[::way], left=np.nan, right=np.nan)
        src = np.where(np.isfinite(src), src, xs)
        k = np.floor(src).astype(int).clip(0, W - 2)
        pm[y] = pm[y, k] * (1 - (src - k))[:, None] + pm[y, k + 1] * (src - k)[:, None]
    return np.dstack([pm[..., :3] * 255 / np.maximum(pm[..., 3:], 1e-3), pm[..., 3]])


def painted(plate: np.ndarray, spec: dict, folder: str, grows: tuple | None = None, own: str = "arm") -> tuple[dict[str, np.ndarray], np.ndarray, dict]:
    """As `pieces`, for a friend whose upper arm is painted on under the forearm, not carried on. `own`: "arm", or "other" for the second one, cut from the body without the first."""
    files = {n: n if own == "arm" else f"other-{n}" for n in ("upper", "open")} | {"armless": "armless" if own == "arm" else "armless-both"}
    load = lambda n: _floor_alpha(np.array(Image.open(os.path.join(folder, f"{files[n]}.png")).convert("RGBA"))).astype(np.float32)
    H, W = plate.shape[:2]
    yy, xx = np.mgrid[0:H, 0:W].astype(np.float32)
    fore = _fill(_outline(spec["fore"], plate), (W, H))
    arm = _fill(_outline(spec["arm"], plate), (W, H)) * (1 - fore)
    rest = _with(plate, fore)
    whole = _fitted(load("upper"), spec["fit"])
    whole = _match(whole, plate, 1 - _soft(arm, -6, 0.1), spec["lit"][2])
    if spec.get("under"):
        # It never reaches out past the plate's own outline.
        whole[..., 3] = np.minimum(whole[..., 3], plate[..., 3])
    t, _, L = _along(spec["upper"], xx, yy)
    # What is seen of it stays the plate's; not the forearm's own outline, which the plate paints on it.
    seen = arm * (1 - _soft(fore, 3, 1))
    if "cap" in spec:
        # What the plate shows above the shoulder's round end is the back's: it would stand up there with the arm.
        n = _along(spec["upper"], xx, yy)[1]
        seen = seen * np.where(t < 0, np.clip((spec["cap"] - np.hypot(t, n)) / 4, 0, 1), 1)
    if spec.get("under"):
        # Both its ends are painted, and what lies on the body's edge: that edge is not hers.
        seen = seen * (1 - _soft(np.clip(plate[..., 3] / 255 - arm - fore, 0, 1), *((5, 1) if own == "arm" else (9, 4))))
        # The body's shade on it goes to the shadow layer, or it would come up with the arm as a dark corner.
        upper = _mix(whole, _evened(plate, whole, seen) if own == "other" else plate, seen)
    else:
        upper = _mix(_with(whole, np.clip((t - 0.35 * L) / 10, 0, 1) * _soft(fore, 6, 1)), plate, seen)
    if "joint" in spec:
        # No line parts the elbow from the forearm: the plate's skin goes on under it, as far as the elbow is round.
        ex, ey = spec["upper"]["to"]
        joint = _soft(_fill(spec["joint"], (W, H)), 0, 2) * np.where((yy > ey) & ((xx > ex) == (spec["rest"]["to"][0] > ex)), np.clip(spec["round"] - np.hypot(xx - ex, yy - ey), 0, 1), 1)
        upper = _mix(upper, _with(plate, np.minimum(arm + fore, 1)), joint)
        grown = np.clip((_along(spec["rest"], xx, yy)[0] + 24) / 34, 0, 1)
        starts = (grown * grown * (3 - 2 * grown))[..., None] * [0, 0, 0, 1] + [1, 1, 1, 0]
    if "root" in spec:
        # Toward the shoulder its skin fades into the body's.
        grown = np.clip((t - spec["root"][0]) / (spec["root"][1] - spec["root"][0]), 0, 1)
        upper = _with(upper, grown * grown * (3 - 2 * grown))
    seam = np.ones((H, W), np.float32)
    if "seam" in spec:
        (_, top), (last, low) = spec["seam"][0], spec["seam"][-1]
        right = _soft(_fill([*_curve(spec["seam"]), (last, low + 30), (W - 1, low + 30), (W - 1, top)], (W, H)), -3, 2)
        seam = np.where((yy > top + 12) & (yy < low) & (xx < W - 12), right, 1)
        upper = _with(upper, seam)
    hidden = np.maximum(arm, fore)
    beside = _fill(spec["beside"], (W, H)) if "beside" in spec else np.zeros((H, W), np.float32)
    behind = _match(_straightened(load("armless"), spec) if "belly" in spec else _shifted(load("armless"), spec["shift"]), plate, hidden, spec["lit"][2], own == "other")
    # The belly that shows when the arm is up: evenly to the belly round it.
    cream = CREAM[spec["lit"][2]]
    round_it = (_soft(fore, 60, 0.1) > 0.5) & (_soft(fore, 24, 0.1) < 0.5) & (hidden < 0.01) & cream(plate) & (plate[..., 3] > 250)
    shown = cream(behind)
    behind[..., :3] += shown[..., None] * (np.median(plate[round_it][:, :3], axis=0) - np.median(behind[(fore > 0.5) & shown & (behind[..., 3] > 250)][:, :3], axis=0))
    behind[..., :3] = np.clip(behind[..., :3], 0, 255)
    # An arm from behind stops at the body's edge: that edge stays the plate's.
    body = _mix(plate, behind, np.maximum.reduce([_soft(arm, *((2, 1) if spec.get("under") else (10, 3))), _soft(fore, 24, 8), _soft(beside, 0, 2)]))
    # The arm's soft shadow on the body is a layer of its own: it goes when the arm lifts, and at rest the whole is the plate.
    # (Nothing of the arm itself: it would show for a moment under the one that lifts. On an arm from behind the belly's shadow counts too.)
    # (Where an arm fades into the body, that is the plate's shoulder.)
    own_skin = _soft(fore if spec.get("under") else np.maximum(arm, fore), -1, 0.7) * seam
    if "root" in spec:
        own_skin = own_skin * np.clip((t - spec["root"][1]) / 6, 0, 1)
    near = np.maximum.reduce([_soft(fore, 36, 4), _soft(arm, 18, 3), _soft(beside, 6, 2)]) * (1 - own_skin)
    if spec.get("under"):
        shade = _shade(plate, _over(body, upper), near)
        whole_again = _over(shade, _over(body, upper))
    else:
        shade = _shade(plate, body, near)
        whole_again = _over(upper, _over(shade, body))
    rest = _over(rest, _shade(plate, whole_again, _soft(fore, *((8, 2) if own == "arm" else (1, 1)))))
    if "joint" in spec:
        rest = rest * starts
    out = {f"{own}-shade": shade, f"{own}-upper": upper, f"{own}-rest": rest}
    joints = lambda p: {k: v for k, v in p.items() if k not in ("scale", "elbow")}
    rig = {"upper": spec["upper"], "hands": {"rest": spec["rest"]}}
    ys, xs = np.nonzero(shade[..., 3] > 2)
    rig["shade"] = [int(v) for v in (xs.min() - 1, ys.min() - 1, xs.max() + 2, min(H, ys.max() + 2))]
    if spec.get("under"):
        rig["under"] = True
    if "root" in spec:
        rig["turns"] = True
    for name in ("open",):
        p = spec[name]
        # Evenly to the lit skin of the arm she stands with, both its pieces together (greeting.spec.ts measures the same).
        hand = _hand(load(name), p, (W, H), np.vstack([upper, rest]), spec["lit"], grows)
        out[f"{own}-{name}"] = hand
        rig["hands"][name] = joints(p)
    return out, body, rig


def other(plate: np.ndarray, body: np.ndarray, spec: dict, folder: str) -> tuple[dict[str, np.ndarray], np.ndarray, dict]:
    """The arm that lies on the body, for a cheer: its layers, the body without either arm, its rig. `body`: the plate without the first one."""
    load = lambda n: _floor_alpha(np.array(Image.open(os.path.join(folder, f"{n}.png")).convert("RGBA"))).astype(np.float32)
    H, W = plate.shape[:2]
    yy, xx = np.mgrid[0:H, 0:W].astype(np.float32)
    back = _snap(_curve(spec["back"][::-1]), plate)
    fore = _fill(_outline(spec["fore"], plate), (W, H))
    arm = _fill([q for kind, points in spec["arm"] for q in (back if kind == "back" else _outline([(kind, points)], plate))], (W, H)) * (1 - fore)
    rest = _with(plate, fore)
    # The upper arm: what is seen of it is the plate's, its end under the forearm is painted; toward the shoulder its skin fades into the back's.
    whole = _match(_fitted(load("other-upper"), spec["fit"]), plate, 1 - _soft(arm, -6, 0.1), "grey")
    t, _, L = _along(spec["upper"], xx, yy)
    ex, ey = spec["upper"]["to"]
    joint = _soft(_fill(spec["elbow"], (W, H)), 0, 2) * np.where((yy > ey) & (xx > ex), np.clip(47 - np.hypot(xx - ex, yy - ey), 0, 1), 1)
    seen = np.maximum(arm * (1 - _soft(fore, 3, 1)), joint * np.minimum(arm + fore, 1))
    grown = np.clip((t - spec["root"][0]) / (spec["root"][1] - spec["root"][0]), 0, 1)
    grown = grown * grown * (3 - 2 * grown)
    # The fold where the resting forearm starts is not the arm's own: painted skin there.
    fx, fy, fr = spec["fold"]
    fold = np.clip((fr - np.hypot(xx - fx, yy - fy)) / 5, 0, 1)
    seen = seen * (1 - fold)
    end = _with(whole, np.clip((t - 0.5 * L) / 10, 0, 1) * np.maximum(_soft(fore, 6, 1), np.clip(fold * 3, 0, 1)))
    upper = _with(_mix(end, plate, seen), grown)
    # The body behind: the belly's edge where the plate has it, and the back's outline the plate's own.
    both = load("armless-both")
    pm = np.dstack([both[..., :3] * both[..., 3:] / 255, both[..., 3]])
    off = np.interp(np.arange(H), *zip(*spec["belly"]))
    edge = np.interp(np.arange(H), [y for _, y in back[::-1]], [x for x, _ in back[::-1]])
    for y in range(int(spec["belly"][0][0]), H):
        line = 628 - (y - 1000) * 0.24
        src = np.arange(W) + off[y] * np.exp(-(((np.arange(W) - line) / 40) ** 2))
        j = np.floor(src).astype(int).clip(0, W - 2)
        pm[y] = pm[y, j] * (1 - (src - j))[:, None] + pm[y, j + 1] * (src - j)[:, None]
    both = np.dstack([pm[..., :3] * 255 / np.maximum(pm[..., 3:], 1e-3), pm[..., 3]])
    hidden = np.maximum(arm, fore)
    behind = _match(both, plate, hidden, "grey")
    # The belly that shows when the arm is up: evenly to the belly round it.
    cream = CREAM["grey"]
    round_it = (_soft(fore, 60, 0.1) > 0.5) & (_soft(fore, 24, 0.1) < 0.5) & (hidden < 0.01) & cream(plate) & (plate[..., 3] > 250)
    here = round_it & cream(behind)
    behind[..., :3] = np.clip(behind[..., :3] + cream(behind)[..., None] * np.median((plate - behind)[here][:, :3], axis=0), 0, 255)
    low = np.interp(np.arange(H), *zip(*spec["below"]))[:, None]
    deep = np.clip((yy - 1160) / 30, 0, 1)
    own = np.clip((xx - (edge[:, None] * (1 - deep) + low * deep) - 9 * (1 - deep)) / 4, 0, 1)
    beside = _fill(spec["beside"], (W, H))
    gone = np.maximum.reduce([_soft(arm, 8, 3) * np.clip((t - spec["root"][1] - 1) / 9, 0, 1), _soft(np.maximum(fore, np.roll(fore, 18, axis=0)), 10, 4), _soft(beside, 2, 2)]) * own
    out = _mix(body, behind, gone)
    # Its soft shadow, as with the first arm.
    near = np.maximum.reduce([_soft(fore, 34, 4), _soft(arm, 16, 3), _soft(beside, 8, 2)]) * (1 - _soft(np.maximum(arm, fore), -1, 0.7))
    shade = _shade(body, out, near)
    rest = _over(rest, _shade(body, _over(upper, _over(shade, out)), _soft(fore, 2, 0.8)))
    a, _, _ = _along(spec["rest"], xx, yy)
    grown = np.clip((a + 24) / 34, 0, 1)
    rest[..., 3] *= grown * grown * (3 - 2 * grown)
    hand = _hand(load("other-open"), spec["open"], (W, H), np.vstack([upper, rest]), (60, 20, "slate"), spec["grows"])
    # What the file's own compression adds to this one, measured in it.
    hand[..., :3] = np.clip(hand[..., :3] + np.array(spec["tint"]), 0, 255)
    _spots(hand, spec["spots"], plate)
    ys, xs = np.nonzero(shade[..., 3] > 2)
    joints = lambda p: {k: v for k, v in p.items() if k not in ("scale", "elbow")}
    rig = {"turns": True, "upper": spec["upper"], "hands": {"rest": spec["rest"], "open": joints(spec["open"])}, "shade": [int(v) for v in (xs.min() - 1, ys.min() - 1, xs.max() + 2, min(H, ys.max() + 2))]}
    return {"other-shade": shade, "other-upper": upper, "other-rest": rest, "other-open": hand}, out, rig


def _snap(points: list[tuple[float, float]], plate: np.ndarray) -> list[tuple[float, float]]:
    """A line drawn by hand along an outline, moved to the painted outline's outer edge: across it, where the dark line ends."""
    p = np.array(points)
    d = np.gradient(p, axis=0)
    n = np.stack([d[:, 1], -d[:, 0]], axis=1) / np.maximum(np.hypot(d[:, 0], d[:, 1]), 1e-6)[:, None]
    light = plate[..., :3].max(axis=-1)
    ts = np.arange(-7, 9.01, 0.25)
    off = []
    for q, m in zip(p, n):
        xy = q + ts[:, None] * m
        j, k = np.floor(xy[:, 0]).astype(int), np.floor(xy[:, 1]).astype(int)
        u, v = xy[:, 0] - j, xy[:, 1] - k
        row = (light[k, j] * (1 - u) + light[k, j + 1] * u) * (1 - v) + (light[k + 1, j] * (1 - u) + light[k + 1, j + 1] * u) * v
        i = int(np.argmin(row[: len(ts) - 12]))
        level = (row[i] + row[min(i + 20, len(ts) - 1)]) / 2
        over = np.nonzero(row[i:] > level)[0]
        off.append(ts[i + over[0]] if len(over) else np.nan)
    off = np.array(off)
    # One odd reading (a corner, a claw's root) does not move the line.
    mid = np.array([np.nanmedian(off[max(0, i - 4) : i + 5]) for i in range(len(off))])
    # Where nothing was read for a stretch: as at its ends.
    k, ok = np.arange(len(off)), np.isfinite(mid)
    mid = np.interp(k, k[ok], mid[ok])
    off = np.where(np.isfinite(off) & (np.abs(off - mid) < 1.5), off, mid)
    return [tuple(q) for q in p + (off - 0.3)[:, None] * n]


def _match(under: np.ndarray, plate: np.ndarray, hole: np.ndarray, of: str, only: bool = False) -> np.ndarray:
    """The painted-in picture in the plate's own colours: evenly corrected by what differs round the hole. `only`: her skin and belly alone tell it, no strap."""
    known = (1 - _soft(hole, 5, 0.1)) * (plate[..., 3] > 250) * (under[..., 3] > 250)
    # Only flat skin tells the tint: not lines that moved a little.
    off = plate[..., :3] - under[..., :3]
    known = known * (np.abs(off).max(axis=-1) < 45)
    if only:
        known = known * (CREAM[of](under) | (SKIN[of](under) & ((under[..., 0] > under[..., 1]) | (of != "orange"))))
    bell = np.exp(-0.5 * (np.arange(-78, 79) / 26.0) ** 2)
    line = lambda v: np.convolve(v, bell / bell.sum(), "same")
    blur = lambda a: np.apply_along_axis(line, 0, np.apply_along_axis(line, 1, a.astype(np.float64)))
    # Cream learns from cream, skin from skin.
    cream = CREAM[of](under).astype(np.float32)
    out = under.copy()
    for kind in (cream, 1 - cream):
        w = known * kind
        den = blur(w)
        for i in range(3):
            tint = blur(off[..., i] * w) / np.maximum(den, 1e-4)
            far = float((off[..., i] * w).sum() / max(w.sum(), 1))
            sure = np.clip(den / 0.02, 0, 1)
            out[..., i] += kind * (tint * sure + far * (1 - sure))
    out[..., :3] = np.clip(out[..., :3], 0, 255)
    return out


def mouth(cid: str, plate: np.ndarray, src_root: str, own: dict) -> tuple[dict[str, np.ndarray], dict]:
    """The open mouth, from the upper lip down: it opens by growing from the lip (Puppet). One that laughs also has its jaw alone, from nearly nothing up, to fade in over the chin."""
    spec = {**MOUTHS[cid], **own}
    if "inner" in spec:
        spec.pop("ajar", None)
    H, W = plate.shape[:2]
    yy, xx = np.mgrid[0:H, 0:W].astype(np.float32)
    im = _floor_alpha(np.array(Image.open(os.path.join(src_root, "greeting", cid, f"{spec.get('file', 'mouth')}.png")).convert("RGBA"))).astype(np.float32)
    lip = _curve(spec["lip"])
    xs, ys = [p[0] for p in lip], [p[1] for p in lip]
    line = np.interp(xx, xs, ys)
    y1 = spec["bottom"]
    # Only what changes, softly into the plate.
    diff = np.abs(np.dstack([im[..., :3] * im[..., 3:] / 255, im[..., 3]]) - np.dstack([plate[..., :3] * plate[..., 3:] / 255, plate[..., 3]])).max(axis=-1)
    m = (diff > 14) & (yy > line - 6) & (yy < y1) & (xx > xs[0] - 6) & (xx < xs[-1] + 6)
    m = _soft(_soft(m.astype(np.float32), 5, 0.1), -3, 1.5) * _soft(_fill(spec["jaw"], (W, H)), 0, 3)
    at = np.linspace(xs[0] - 8, xs[-1] + 8, 21 if "inner" in spec else 11)
    rig = {"x": [xs[0] - 8, xs[-1] + 8], "lip": [round(float(np.interp(x, xs, ys)) - 6, 1) for x in at], "bottom": y1 + 6, **({"ajar": spec["ajar"]} if "ajar" in spec else {})}
    if "inner" in spec:
        inner = _curve(spec["inner"])
        rig |= {"inner": [round(max(float(np.interp(x, [p[0] for p in inner], [p[1] for p in inner])), float(np.interp(x, xs, ys))) + 3, 1) for x in at], "speaks": spec["speaks"]}
        lower = np.interp(xx, at, rig["inner"])
        below = np.clip((yy - lower) / 8, 0, 1)
        near = 1 - below * below * (3 - 2 * below)
        return {"mouth": _with(im, m), **{f"jaw-{i}": _with(im, m * (yy > lower - 2) * (near + (1 - near) * k)) for i, k in enumerate((0, 0.33, 0.67))}}, rig
    return {"mouth": _with(im, m)}, rig


def hinged(cid: str, plate: np.ndarray, folder: str) -> tuple[dict[str, np.ndarray], np.ndarray, dict]:
    """A jaw that comes down whole: the head without it and the mouth behind it (painted), his own jaw, his own upper teeth over it."""
    spec = JAWS[cid]
    H, W = plate.shape[:2]
    load = lambda n: _floor_alpha(np.array(Image.open(os.path.join(folder, f"{n}.png")).convert("RGBA"))).astype(np.float32)
    jaw = load("jaw")
    # What the jaw never covers stays the plate's.
    behind = _soft((jaw[..., 3] > 8).astype(np.float32), 3, 1.5)
    body = _mix(plate, load("jawless"), behind)
    fangs = np.maximum.reduce([_fill(_snap(_curve([*t, t[0]]), plate), (W, H)) for t in spec["fangs"]])
    return {"jaw": jaw, "fangs": _with(plate, _soft(fangs, 0, 0.6))}, body, {"at": spec["at"], "back": spec["back"]}


def _cell(piece: dict) -> tuple[float, float, float, float]:
    """The upright box round a piece's strip."""
    if "bent" in piece:
        pts = _bent(piece)
        return min(p[0] for p in pts), min(p[1] for p in pts), max(p[0] for p in pts), max(p[1] for p in pts)
    (x0, y0), (x1, y1) = piece["from"], piece["to"]
    L = float(np.hypot(x1 - x0, y1 - y0))
    c, s = (x1 - x0) / L, (y1 - y0) / L
    pts = [(x0 + c * t - s * n, y0 + s * t + c * n) for t in (-piece["out"][0], L + piece["out"][1]) for n in (-piece["half"][0], piece["half"][1])]
    return min(p[0] for p in pts), min(p[1] for p in pts), max(p[0] for p in pts), max(p[1] for p in pts)


def _loose(name: str, arr: np.ndarray, box: tuple[float, float, float, float], canvas: tuple[int, int], origin: tuple[int, int], full: float) -> list:
    """A piece in the sheet, full and half size, with all of its box, so its strip never reads a neighbour."""
    x0, y0 = (int(np.floor((box[i] - origin[i]) / 2)) * 2 - 2 for i in (0, 1))
    x1, y1 = (int(np.ceil((box[i + 2] - origin[i]) / 2)) * 2 + 2 for i in (0, 1))
    whole = Image.fromarray(np.clip(np.rint(arr), 0, 255).astype(np.uint8)).crop((*origin, origin[0] + canvas[0], origin[1] + canvas[1]))
    im = whole.crop((x0, y0, x1, y1))
    w, h = x1 - x0, y1 - y0
    half = (f"{name}@2", _premul_resize(im, (w // 2, h // 2)), (x0 // 2, y0 // 2, w // 2, h // 2), (round(canvas[0] / 2), round(canvas[1] / 2)))
    if full == 1:
        return [(name, im, (x0, y0, w, h), canvas), half]
    size = (round(canvas[0] * full), round(canvas[1] * full))
    a, b, c, d = int(np.floor(x0 * full)), int(np.floor(y0 * full)), int(np.ceil(x1 * full)), int(np.ceil(y1 * full))
    return [(name, _premul_resize(whole, size).crop((a, b, c, d)), (a, b, c - a, d - b), size), half]


def build(cid: str, src_root: str, public_root: str, review: str | None, two: bool) -> None:
    """`two`: the friend in the maze, who also cheers: both arms, both.json. Else as all five stand on the welcome screen together: arm.json."""
    lids = [p for p in (os.path.join(src_root, "greeting", cid, f"{n}.png") for n in (["other-happy"] if two else []) + ["happy"]) if os.path.exists(p)]
    c = cut(cid, src_root, public_root, {"laugh": lids[0]} if lids else {})
    layers, canvas, (ux0, uy0, _, _), frame = c["layers"], c["canvas"], c["crop"], c["frame"]
    spec = ARMS[cid]["other"] if two else {}
    folder = os.path.join(src_root, "greeting", cid)
    jaw = None
    if cid in JAWS:
        limbs, body, jaw = hinged(cid, layers["plate"], folder)
        arm = {}
    else:
        limbs, body, arm = painted(layers["plate"], ARMS[cid], folder, spec.get("grows")) if "fit" in ARMS[cid] else pieces(cid, layers["plate"], src_root)
    second = None
    if two:
        more, body, second = other(layers["plate"], body, spec, folder) if "back" in spec else painted(body, spec, folder, spec.get("grows"), "other")
        limbs |= more
        arm["high"] = True
        if second.get("under"):
            second["high"] = True
        if cid in PALMS:
            flat, hands = palms(cid, folder, limbs, {"arm": ARMS[cid].get("lit", (150, 90, "red")), "other": (60, 20, "slate") if "back" in spec else spec["lit"]})
            limbs |= flat
            arm["hands"]["palm"], second["hands"]["palm"] = hands["arm"], hands["other"]
    lips, gape = mouth(cid, body, src_root, spec.get("mouth", {})) if not jaw else ({}, {})
    # The full-size layers are as large as on the plain puppet (puppet.py): four of these sheets, Giganto's and the
    # opening's close-up are on the GPU together.
    plain = json.load(open(os.path.join(public_root, "assets", "characters", cid, "puppet", "puppet.json")))["textures"][0]["frames"]
    full = next(f["sourceSize"]["w"] for f in plain if f["filename"] == "plate") / canvas[0]
    items = _items({**layers, "plate": body}, full, canvas, c["crop"], frame, c["load"])
    boxes = {n: tuple(f(np.nonzero(a[..., 3] > 0)[i]) + e for i, f, e in ((1, np.min, -1), (0, np.min, -1), (1, np.max, 2), (0, np.max, 2))) for n, a in limbs.items()} if jaw else {}
    boxes |= {n: (gape["x"][0], min(gape["lip" if n == "mouth" else "inner"]), gape["x"][1], gape["bottom"]) for n in lips}
    for own, r in (("arm", arm), ("other", second)):
        if r:
            boxes |= {f"{own}-upper": _cell(r["upper"]), **({f"{own}-core": _cell(r["core"])} if "core" in r else {}), **({f"{own}-shade": r["shade"]} if "shade" in r else {}), **{f"{own}-{k}": _cell(v) for k, v in r["hands"].items()}}
    for name, arr in {**limbs, **lips}.items():
        # (The palms have one picture for every screen, about as large as the largest shows them; below it has both names.)
        palm = name.endswith("-palm")
        items += _loose(name, arr, boxes[name], canvas, (ux0, uy0), 0.7 if palm else full)[: 1 if palm else 2]
    # The painted corner frames others read are never drawn beside the mesh: a page of their own stays off the GPU (puppet.ts).
    page, frames = _pack([i for i in items if i[0] not in CORNER])
    frames += [{**f, "filename": f"{f['filename']}@2"} for f in frames if f["filename"].endswith("-palm")]
    painted_page, painted_frames = _pack([i for i in items if i[0] in CORNER])
    move = lambda p: {k: ([round(v[0] - ux0, 1), round(v[1] - uy0, 1), *v[2:]] if k in ("from", "to", "lay") else list(v) if isinstance(v, tuple) else v) for k, v in p.items()}
    sp = RIGS[cid]["spine"]
    limb = lambda r: {"upper": move(r["upper"]), **({"core": move(r["core"])} if "core" in r else {}), "hands": {k: move(v) for k, v in r["hands"].items()}, **{k: True for k in ("under", "turns", "high") if r.get(k)}, **({"shade": [r["shade"][0] - ux0, r["shade"][1] - uy0, r["shade"][2] - ux0, r["shade"][3] - uy0]} if "shade" in r else {})}
    rig = {
        "canvas": list(canvas),
        "frame": list(frame),
        "spine": {"x": sp["x"] - ux0, "chest": sp["chest"] - uy0, "chin": sp["chin"] - uy0},
        "eyes": c["eyes"],
        **({"arm": limb(arm)} if arm else {}),
        **({"jaw": {"at": [jaw["at"][0] - ux0, jaw["at"][1] - uy0], "back": [v - ux0 for v in jaw["back"]]}} if jaw else {}),
        **({"other": limb(second)} if second else {}),
        **({"meet": [[round(x - ux0, 1), round(y - uy0, 1)] for x, y in hands["meet"]]} if two and cid in PALMS else {}),
        **({} if jaw else {"mouth": {"x": [v - ux0 for v in gape["x"]], "lip": [round(v - uy0, 1) for v in gape["lip"]], "bottom": gape["bottom"] - uy0, **({"inner": [round(v - uy0, 1) for v in gape["inner"]]} if "inner" in gape else {}), **{k: gape[k] for k in ("ajar", "speaks") if k in gape}}}),
        "decodedBytes": page.width * page.height * 4,
    }
    name = "jaw" if jaw else "both" if two else "arm"
    out = os.path.join(public_root, "assets", "characters", cid, "jaw" if jaw else "arm")
    os.makedirs(out, exist_ok=True)
    kb = sum(_save_webp(p, os.path.join(out, f"{n}-0.webp"), QUALITY, 90) for n, p in ((name, page), ("corner", painted_page))) / 1024
    sheet = lambda name, p, frames: {"image": f"{name}-0.webp", "format": "RGBA8888", "size": {"w": p.width, "h": p.height}, "scale": 1, "frames": frames}
    textures = [{**sheet(name, page, frames), "rig": rig}, sheet("corner", painted_page, painted_frames)]
    with open(os.path.join(out, f"{name}.json"), "w") as fh:
        json.dump({"textures": textures, "meta": {"app": "tools/art/arm.py", "version": "1"}}, fh, separators=(",", ":"))
    print(f"{cid} {name}: {page.width}x{page.height}, {rig['decodedBytes'] / 2**20:.2f} MiB decoded, full layers at {full:.2f}, {kb:.0f} KB")
    under = [body, limbs["jaw"]] if jaw else [limbs["arm-upper"], body, limbs["arm-shade"]] if arm.get("under") else [body, *([limbs["arm-shade"]] if "arm-shade" in limbs else []), limbs["arm-upper"]]
    whole_again = np.zeros_like(body)
    more = [f"other-{n}" for n in ("shade", "upper", "rest")] if second else []
    if second and second.get("under"):
        under = [limbs["other-upper"], *under, limbs["other-shade"]]
        more = ["other-rest"]
    for layer in [*under, limbs["fangs" if jaw else "arm-rest"], *(limbs[n] for n in more)]:
        whole_again = _over(layer, whole_again)
    err = np.abs(whole_again - layers["plate"]).max(axis=-1)
    print(f"{cid} arm at rest vs the plate: max {err.max():.0f}/255, pixels off by > 12: {(err > 12).sum()}, by > 40: {(err > 40).sum()}")
    if review:
        for n, a in {"body": body, "again": whole_again, "plate": layers["plate"], **limbs, **lips, **({} if jaw else {"gape": _over(lips["mouth"], body)})}.items():
            Image.fromarray(np.clip(a, 0, 255).astype(np.uint8)).save(os.path.join(review, f"{n}.png"))


if __name__ == "__main__":
    root = os.path.normpath(os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", ".."))
    who = sys.argv[3] if len(sys.argv) > 3 else "rocky"
    build(who, sys.argv[1] if len(sys.argv) > 1 else os.path.join(root, "art", "source"), os.path.join(root, "public"), sys.argv[2] if len(sys.argv) > 2 else None, "other" in ARMS.get(who, {}) and "one" not in sys.argv)
