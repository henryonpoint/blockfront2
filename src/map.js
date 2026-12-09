// Where the battle happens on the Giza island: the two camps and the control points.
// Positions are in the diorama's own coordinates (1 unit = 1 m). Blue camps on the desert plateau behind the
// pyramid, Red on the riverbank below the scarp.
export const GIZA = {
  name: 'Giza',
  bases: { blue: { x: -38, z: -72, r: 8, face: 0.5 }, red: { x: -24, z: 80, r: 7, face: Math.PI - 0.4 } },
  points: [
    { id: 'A', name: 'Tombs', x: -86, z: 20, r: 11 },
    { id: 'B', name: 'Pyramid top', x: -21, z: -22, r: 12, high: true },
    { id: 'C', name: 'Quarry', x: 41, z: -61, r: 12 },
    { id: 'D', name: 'Harbour', x: 16, z: 42, r: 9 },
    { id: 'E', name: 'Town', x: 86, z: -8, r: 12 },
  ],
};
