export const BAND_OPTIONS = [
    { value: "HF", label: "HF (3-30 MHz)" },
    { value: "VHF", label: "VHF (30-300 MHz)" },
    { value: "UHF", label: "UHF (300-3000 MHz)" },
  
];

export const SIGNAL_TYPE_OPTIONS = [
  { value: "Known", label: "Known" },
  { value: "Unknown", label: "Unknown" },
  { value: "Drone Signals", label: "Drone Signals" },
  { value: "PMR Radios", label: "PMR Radios" },
  { value: "TETRA", label: "TETRA" },
  { value: "LoRa / LoRaWAN", label: "LoRa / LoRaWAN" },
  { value: "HF Communication", label: "HF Communication" },
  { value: "Others", label: "Others" },
];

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
