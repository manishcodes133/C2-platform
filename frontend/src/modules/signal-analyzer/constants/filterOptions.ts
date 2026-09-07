export const BAND_OPTIONS = [
  { value: "HF", label: "HF (3-30 MHz)" },
  { value: "VHF", label: "VHF (30-300 MHz)" },
  { value: "UHF", label: "UHF (300-3000 MHz)" },

];

export const PROTOCOL_OPTIONS = [
  { value: "AM", label: "AM" },
  { value: "FM", label: "FM" },
  { value: "TETRA", label: "TETRA" },
  { value: "DMR", label: "DMR" },
  { value: "Cellular", label: "Cellular" },
  { value: "LoRa", label: "LoRa" },
  { value: "Aeronautical", label: "Aeronautical" },
  { value: "Digital", label: "Digital" },
  { value: "Unknown", label: "Unknown" },
];

export const SIGNAL_TYPE_OPTIONS = PROTOCOL_OPTIONS;

export const MODULATION_OPTIONS = [
  "All",
  "FM",
  "AM",
  "USB",
  "LSB",
  "OFDM",
  "TETRA",
  "LoRa",
  "FSK",
];

export const QUICK_TIME_OPTIONS = [
  { value: 1, label: "1 Hour" },
  { value: 6, label: "6 Hours" },
  { value: 12, label: "12 Hours" },
  { value: 24, label: "24 Hours" },
];

export const LOCATION_OPTIONS = [
  "All Locations",
  "Itanagar",
  "Along",
  "Tezu",
  "Walong",
  "Rongli",
  "Ziro",
  "Dirang",
  "Kohima",
  "Aizawl",
];
