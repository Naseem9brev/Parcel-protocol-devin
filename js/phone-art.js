// Phone art path resolver backed by Dooku's assets/phone_art.json mapping.
// Embedded synchronously to avoid adding a serial network RTT before panel 1 / city load;
// tests/smoke.mjs asserts 1:1 parity with assets/phone_art.json and validates every WebP blob.
export const PHONE_ART_MAP = Object.freeze({
  'assets/cinematic/alt_birth.webp': 'assets/cinematic/phone/alt_birth.webp',
  'assets/cinematic/panel1_lab_tube.webp': 'assets/cinematic/phone/panel1_lab_tube.webp',
  'assets/cinematic/panel2_first_fix.webp': 'assets/cinematic/phone/panel2_first_fix.webp',
  'assets/cinematic/panel3_cheer.webp': 'assets/cinematic/phone/panel3_cheer.webp',
  'assets/cinematic/panel4_first_jobs.webp': 'assets/cinematic/phone/panel4_first_jobs.webp',
  'assets/cinematic/panel5_bug_escapes.webp': 'assets/cinematic/phone/panel5_bug_escapes.webp',
  'assets/cinematic/panel6_run.webp': 'assets/cinematic/phone/panel6_run.webp',
  'assets/props/skyline_far_wide.webp': 'assets/props/phone/skyline_far_wide.webp',
  'assets/cities/london/london_skyline_far.png': 'assets/cities/london/phone/london_skyline_far.webp',
  'assets/cities/london/london_skyline_mid.png': 'assets/cities/london/phone/london_skyline_mid.webp',
  'assets/cities/ny/nyc_skyline_far_wide.png': 'assets/cities/ny/phone/nyc_skyline_far_wide.webp',
  'assets/cities/austin/skyline_far_wide_austin.png': 'assets/cities/austin/phone/skyline_far_wide_austin.webp',
  'assets/cities/austin/skyline_mid_austin.png': 'assets/cities/austin/phone/skyline_mid_austin.webp',
  'assets/cities/dc/dc_skyline_far_wide.png': 'assets/cities/dc/phone/dc_skyline_far_wide.webp',
  'assets/cities/singapore/skyline_far_wide.png': 'assets/cities/singapore/phone/skyline_far_wide.webp',
  'assets/cities/tokyo/tokyo_skyline_far.png': 'assets/cities/tokyo/phone/tokyo_skyline_far.webp',
  'assets/cities/tokyo/tokyo_skyline_mid.png': 'assets/cities/tokyo/phone/tokyo_skyline_mid.webp'
});

export function isPhoneArtViewport() {
  if (typeof window === 'undefined') return false;
  const w = window.innerWidth || 0;
  const h = window.innerHeight || 0;
  if (w > 0 && h > 0 && Math.min(w, h) <= 500) return true;
  try {
    if (window.matchMedia && window.matchMedia('(pointer: coarse)').matches && Math.max(w, h) <= 960) {
      return true;
    }
  } catch {}
  return false;
}

export function resolveArtPath(src) {
  if (!src || !isPhoneArtViewport()) return src;
  return PHONE_ART_MAP[src] || src;
}
