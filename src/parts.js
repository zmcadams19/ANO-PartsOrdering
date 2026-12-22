// Starter parts list. A DRAFT of common irrigation parts to correct on the office page (Parts list);
// it is loaded once, the first time the app runs. Vendors follow the AnO inventory standard.
const C = 'Central Pro Supply', W = 'Winsupply';
const group = (category, vendor, unit, names) => names.map(name => ({ category, vendor, unit, name, number: '' }));
export const STARTER = [
  ...group('Poly fittings', C, 'each', ['Poly coupling 1"', 'Poly coupling 1-1/4"', 'Poly elbow 1"', 'Poly tee 1"', 'Poly tee 1" x 1/2" FPT', 'Poly male adapter 1"', 'Clamp 1"', 'Clamp 1-1/4"']),
  ...group('PVC fittings', C, 'each', ['PVC coupling 1"', 'PVC elbow 90° 1"', 'PVC elbow 45° 1"', 'PVC tee 1"', 'PVC male adapter 1"', 'PVC female adapter 1"', 'PVC cap 1"', 'PVC slip fix 1"']),
  ...group('PVC fittings', C, 'can', ['PVC primer', 'PVC glue']),
  ...group('Pipe', C, 'roll', ['Poly pipe 1"', 'Poly pipe 1-1/4"', 'Drip line', 'Swing pipe']),
  ...group('Pipe', C, 'stick', ['PVC pipe 1"', 'PVC pipe 1-1/4"']),
  ...group('Rotors', C, 'each', ['Rotor 4"', 'Rotor 6"', 'Rotor 12"']),
  ...group('Sprays and nozzles', C, 'each', ['Spray body 4"', 'Spray body 6"', 'Spray body 12"', 'Spray nozzle 8 ft', 'Spray nozzle 10 ft', 'Spray nozzle 12 ft', 'Spray nozzle 15 ft', 'Rotary nozzle', 'Swing elbow 1/2"']),
  ...group('Valves and boxes', C, 'each', ['Zone valve 1"', 'Drip zone valve kit', 'Valve solenoid', 'Valve box 6" round', 'Valve box 10" round', 'Valve box standard', 'Valve box lid']),
  ...group('Controllers and sensors', C, 'each', ['Controller', 'Zone expansion module', 'Wi-Fi module', 'Rain sensor']),
  ...group('Wire', C, 'roll', ['Irrigation wire, multi-strand']),
  ...group('Wire', C, 'each', ['Waterproof wire connector']),
  ...group('Backflow and plumbing', C, 'each', ['Backflow assembly 3/4"', 'Backflow assembly 1"', 'Backflow repair kit']),
  ...group('Backflow and plumbing', W, 'each', ['Copper elbow 1"', 'Copper coupling 1"', 'Ball valve 1"']),
  ...group('Backflow and plumbing', W, 'stick', ['Copper pipe 1"']),
  ...group('Supplies', C, 'bundle', ['Marking flags']),
  ...group('Supplies', C, 'can', ['Marking paint']),
];
