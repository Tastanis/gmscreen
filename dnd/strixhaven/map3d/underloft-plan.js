// The plan of the Underloft (December 2026): where everything lies, how high, which roads join it, and what each place is called. underloft.js makes the ground and the two sewers from it,
// underloft-places.js fills the places. Nothing here is drawn; change a number and the ground, the roads and the names move with it.
const hypot = Math.hypot;

// ---- the plan, seen from above (x to the right, z towards the usual view). Heights are counted from the bottom of the pit; the campus's own rock floor lies at SINK
export const SINK = 90, BANK = 45;   // BANK: the walkways beside the trunk lie one above this
export const TRUNK = { z: -920, from: 694, to: 1442, half: 13.75, walk: 34 };
export const CISTERN = { x: 1226, z: -920, pool: 42, r: 64 };
export const MARKET = { x0: 1299, x1: 1409, z: -920, half: 24.4 }, GATE = { x: 852, z: -920 };
// the great lake: its west shore, from the north edge of the map down past the headland, the cove the sewers fall into and the quay, and on to the south. East of this line it is water, to the edge of the map and beyond it
export const LAKE = { y: 6 }, QUAY = { x: 1528, z0: -842, z1: -592 };
export const SHORE = [[700, -3600], [900, -3000], [1000, -2420], [1085, -2140], [1050, -1985], [1170, -1860], [1330, -1805], [1450, -1705], [1600, -1660], [1720, -1575], [1806, -1440], [1822, -1300], [1846, -1170], [1842, -1060], [1800, -985], [1745, -952], [1690, -948], [1620, -950], [1548, -950], [1500, -948], [1456, -940], [1441, -920], [1446, -898], [1466, -876], [1500, -858], [1526, -848],
  [1528, -830], [1528, -596], [1540, -566], [1590, -524], [1655, -474], [1640, -385], [1690, -270], [1648, -150], [1700, -20], [1762, 90], [1730, 215], [1800, 330], [1905, 410], [2060, 530], [2300, 650], [3600, 1100]];
// where the map ends, east and north; past it the lake goes on into the dark. LAND: the ground is worked out this far and no further, the rest is water and rock
export const EDGE = { x: 1890, z: 2182 }, LAND = [600, -1600, 1868, -356];
// what stands in the lake, and the boats that are always under way: `at` a closed line, `takes` how many seconds once round, `low` how deep it lies in the water
export const ISLES = { beacon: { at: [1806, -752], r: 34 }, rafts: { at: [1764, -424], r: 50 }, wreck: { at: [1672, -884], r: 34 }, hand: { at: [1794, -196], r: 28 }, grove: { at: [1560, -1852], r: 48 }, bones: { at: [1836, -1730], r: 66 }, arch: { at: [1905, -1140], r: 66, from: [1848, -1132], to: [1966, -1150] } };
export const ROUTES = [
  { name: 'black cutter', make: 'cutter', takes: 460, low: 1.2, at: [[1732, -664], [1736, -790], [1782, -884], [1868, -980], [1908, -1080], [1908, -1140], [1906, -1210], [1920, -1390], [2010, -1590], [2230, -1720], [2440, -1500], [2440, -960], [2240, -560], [2010, -470], [1880, -520], [1790, -590]] },
  { name: 'ferryman', make: 'punt', takes: 250, low: .5, from: .3, at: [[1452, -1846], [1500, -1772], [1610, -1758], [1690, -1830], [1668, -1930], [1560, -1962], [1470, -1930]] },
  { name: 'fisher', make: 'punt', takes: 230, low: .5, from: .6, at: [[1722, -292], [1800, -318], [1872, -268], [1880, -170], [1812, -116], [1734, -144], [1716, -214]] }];
// the ink's way: each stretch lies level (or nearly), and between two stretches it falls
export const INK = [[[1500, 82, -1392], [1494, 81.5, -1340], [1470, 81, -1288], [1456, 80.5, -1240]], [[1454, 63, -1232], [1448, 62.6, -1186], [1468, 62, -1134], [1494, 61.5, -1090]], [[1498, 47, -1082], [1512, 46.8, -1040], [1534, 46.4, -1002], [1540, 46, -962]]];
export const CRYPT = { at: [866, -1134], half: 72, turn: .1, top: 68, tiers: 6, step: 8, wide: 9 };
export const STACKS = { at: [1128, -1290], r: [152, 176], y: 54, rise: 28, ledges: 5 };
export const GORGE = [[1352, -1412], [1330, -1330], [1346, -1240], [1322, -1150], [1330, -1070]];
export const VAULT = { at: [1612, -1192], turn: -.42, y: 58 };
export const PIT = { at: [1150, -726], r: 58, top: 41, floor: 19 };
export const TAVERN = { at: [962, -684], turn: .1, y: 39 };
export const DEN = { at: [796, -772], r: [86, 78], y: 41 };
export const STILLS = { at: [1184, -528], r: [92, 62], y: 34 };
export const DOCK = { y: 11 };
export const DROP = { at: [1652, -1036], r: 25, floor: 1, top: 60 };            // the shaft down to the tunnels below these
export const WOOD = { at: [1300, -764], r: [62, 56], y: 38 };                    // the toadstool wood
export const STREET = { at: [1050, -1030], half: [56, 38], y: 50, turn: .05 };   // what is left of an older street
export const PENS = { at: [848, -616], r: [58, 36], y: 38 };                     // the beast-seller's pens
export const MOUTHS = [[984, -1306, 72, .3], [1596, -1312, 76, -.1], [1722, -1000, 60, -1.45]];   // tunnels that go on into the rock: x, z, how high, which way they look
export const CAMPS = [[958, -826, 43], [1558, -1006, 50], [1392, -590, 34], [1264, -484, 34]];
// roads and tunnels: [half its width, what it is laid with, points]. 0 cobbles, 1 flagstones, 2 trodden earth
export const ROADS = [
  [8, 0, [[1226, 46, -862], [1220, 45, -838], [1196, 42, -812], [1160, 41, -800]]],                                                        // from the cistern down to the fighting pit
  [7, 0, [[1160, 41, -800], [1104, 41, -800], [1068, 40.5, -770], [1046, 40, -724], [1020, 39.5, -692]]],                                 // ... and to the tavern
  [6, 0, [[906, 39.5, -700], [880, 40.5, -716], [856, 41, -738], [826, 41, -760]]],                                                        // the tavern to the den
  [6, 0, [[846, 46, -884], [850, 44, -856], [838, 41.5, -826], [818, 41, -796]]],                                                          // the den to the toll gate
  [7, 0, [[1190, 46, -962], [1180, 49, -1000], [1150, 53, -1050], [1136, 54, -1100], [1132, 54.5, -1130]]],                               // up to the Stacks
  [6, 1, [[966, 46, -958], [956, 49, -990], [936, 56, -1018], [904, 64, -1034], [872, 68, -1046]]],                                       // up to the crypts
  [6, 2, [[1420, 46, -962], [1440, 48, -1010], [1424, 54, -1060], [1412, 61, -1110], [1426, 63, -1142], [1443, 63.4, -1156]]],                                  // past the gorge
  [6, 2, [[1480, 63.4, -1154], [1504, 63, -1144], [1530, 62, -1136], [1566, 59.5, -1128], [1588, 58, -1140]]],                                                  // over the ink to the vault
  [7, 0, [[1376, 46, -886], [1384, 43, -856], [1392, 34, -818], [1398, 24, -780], [1410, 15, -742], [1436, 11, -716], [1470, 11, -714], [1500, 11, -715]]],                    // from the market down to the dock
  [6, 2, [[1408, 13, -700], [1368, 15, -668], [1324, 18, -644], [1288, 22, -612], [1262, 28, -580], [1240, 34, -552]]],                    // the smugglers' run: a tunnel cut open, from the dock to the stills
  [6, 2, [[1128, 34, -548], [1086, 33, -566], [1046, 31, -590], [1014, 29, -622], [992, 28, -646]]],                                       // ... and on into the tavern's cellar
  [5, 2, [[808, 41, -706], [822, 40, -684], [836, 38, -654]]],                                                                             // the den to the beast pens
  [5, 2, [[1020, 55, -1196], [1000, 60, -1226], [990, 67, -1264], [984, 72, -1300]]],                                                      // from the Stacks into the rock
  [5, 2, [[1536, 62, -1138], [1548, 68, -1190], [1560, 73, -1250], [1590, 76, -1306]]],                                                    // from the vault road into the rock
  [5, 2, [[1580, 59, -1122], [1602, 59, -1092], [1618, 60, -1066]]], [5, 2, [[1684, 60, -1022], [1704, 60, -1008], [1718, 60, -1002]]],     // to the Long Drop, and on into the rock
  [5, 2, [[1232, 45, -838], [1262, 41, -820], [1284, 38, -800]]], [5, 2, [[1346, 38, -776], [1372, 34, -790], [1390, 32, -806]]],           // through the toadstool wood
  [5, 1, [[1140, 53, -1066], [1118, 51, -1046], [1096, 50, -1036]]],                                                                       // to the buried street
];
// what is what: the names shown when somebody points at a place
export const SPOTS = [
  ['The cistern, under the stair from Grandloft Hall', 1226, -920, 66], ['The floating market', 1354, -920, 62], ['The ratfolk’s toll gate', 862, -920, 56], ['The main sewer', 1010, -920, 36], ['The main sewer', 760, -920, 36], ['The main sewer', 1110, -920, 36],
  ['The Stacks: hideouts and back-room shops', 1128, -1262, 150], ['The poison-seller, in the Stacks', 1046, -1160, 17], ['The fortune-teller, in the Stacks', 1076, -1160, 17], ['The forger, in the Stacks', 1105, -1160, 17], ['The pawnbroker, in the Stacks', 1152, -1160, 17], ['The tooth-puller, in the Stacks', 1181, -1160, 17], ['The card den, in the Stacks', 1211, -1160, 17], ['The spider’s gorge', 1336, -1300, 48], ['The spider’s gorge', 1336, -1200, 48], ['The spider’s gorge', 1328, -1100, 48], ['The old crypts', 866, -1134, 90], ['The vault, and the thieves digging into it', 1606, -1176, 84],
  ['The ink sewer', 1490, -1340, 34], ['The ink sewer', 1456, -1240, 34], ['The ink sewer', 1460, -1160, 32], ['The ink sewer', 1510, -1050, 36], ['Pipe Town, the ratfolk’s den', 796, -772, 88], ['The Redaction, a tavern', 962, -684, 66], ['The fighting pit', 1150, -726, 76],
  ['The stills', 1184, -528, 88], ['The smugglers’ dock, on the great lake', 1556, -717, 150], ['The smugglers’ tunnel', 1336, -652, 44], ['The smugglers’ tunnel', 1064, -578, 40],
  ['The Long Drop, a shaft to the tunnels below', 1652, -1036, 44], ['The toadstool wood', 1300, -764, 62], ['The buried street, older than the hall above', 1050, -1030, 60], ['The beast-seller’s pens', 848, -616, 56], ...MOUTHS.map(([x, z]) => ['A tunnel, leading on into the rock', x, z, 26]), ...CAMPS.map(([x, z]) => ['Somebody’s camp', x, z, 20]),
  ['The lantern rock, that brings the boats home', ...ISLES.beacon.at, 44], ['The lake folk’s rafts', ...ISLES.rafts.at, 52], ['A wreck', ...ISLES.wreck.at, 34], ['A hand of stone, older than the lake', ...ISLES.hand.at, 40], ['The isle of toadstools', ...ISLES.grove.at, 56], ['The bones of something very old', ...ISLES.bones.at, 66], ['The great arch: the way out to open water', ...ISLES.arch.at, 58]];
// the rest of the water: `at` is where somebody points
export const OPEN_WATER = 'The great lake, that goes on into the dark';
export const spotAt = (x, z) => { let best = null, b = 1; for (const s of SPOTS) { const d = hypot(x - s[1], z - s[2]) / s[3]; if (d < b) { b = d; best = s; } } return best; };
