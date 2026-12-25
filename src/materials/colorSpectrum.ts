export type Spectrum = { hue: number; saturation: number; value: number };

function channels(hex: string): number[] {
  const rgb = Number.parseInt(hex.slice(1), 16);
  return [rgb >> 16, (rgb >> 8) & 255, rgb & 255].map((channel) => channel / 255);
}

export function hexToSpectrum(hex: string, previousHue = 0): Spectrum {
  const [red, green, blue] = channels(hex);
  const value = Math.max(red, green, blue);
  const chroma = value - Math.min(red, green, blue);
  if (!chroma) return { hue: previousHue, saturation: 0, value };
  let sector = (red - green) / chroma + 4;
  if (value === red) sector = (green - blue) / chroma;
  else if (value === green) sector = (blue - red) / chroma + 2;
  return { hue: (sector * 60 + 360) % 360, saturation: chroma / value, value };
}

export function spectrumToHex({ hue, saturation, value }: Spectrum): string {
  const channel = (offset: number): string => {
    const position = (offset + hue / 60) % 6;
    const part = value * (1 - saturation * Math.max(0, Math.min(position, 4 - position, 1)));
    return Math.round(part * 255)
      .toString(16)
      .padStart(2, '0');
  };
  return `#${channel(5)}${channel(3)}${channel(1)}`;
}

export function normalizeHex(value: unknown): string | null {
  const text = String(value || '')
    .trim()
    .toLowerCase();
  return /^#?[0-9a-f]{6}$/.test(text) ? `#${text.replace(/^#/, '')}` : null;
}
