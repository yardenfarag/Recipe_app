// The fridge cast: flat food characters with faces, drawn in a 100 x 100 box, in the grid's illustration style.
// avatar(name, mood) returns an <svg>. Moods: neutral, sad, happy, shock, smug, meh.

const INK = '#2a2634';

function face(cx, eyeY, mood, eyeGap = 8) {
  const ex = [cx - eyeGap, cx + eyeGap], my = eyeY + 11;
  let eyes, mouth, brows = '';
  if (mood === 'meh') {
    eyes = ex.map(x => `<ellipse cx="${x}" cy="${eyeY + 1}" rx="3.8" ry="2" fill="${INK}"/>`).join('');
  } else if (mood === 'happy') {
    eyes = ex.map(x => `<path d="M${x - 4} ${eyeY + 1} Q${x} ${eyeY - 4} ${x + 4} ${eyeY + 1}" stroke="${INK}" stroke-width="2.6" fill="none" stroke-linecap="round"/>`).join('');
  } else {
    const r = mood === 'shock' ? 4.6 : 3.6;
    eyes = ex.map(x => `<ellipse cx="${x}" cy="${eyeY}" rx="${r}" ry="${r + .6}" fill="${INK}"/><circle cx="${x + 1.2}" cy="${eyeY - 1.4}" r="1.2" fill="#fff"/>`).join('');
  }
  if (mood === 'sad') {
    brows = `<path d="M${ex[0] - 5} ${eyeY - 6} L${ex[0] + 3} ${eyeY - 9}" stroke="${INK}" stroke-width="2.4" stroke-linecap="round"/><path d="M${ex[1] + 5} ${eyeY - 6} L${ex[1] - 3} ${eyeY - 9}" stroke="${INK}" stroke-width="2.4" stroke-linecap="round"/>`;
    mouth = `<path d="M${cx - 6} ${my + 3} Q${cx} ${my - 3} ${cx + 6} ${my + 3}" stroke="${INK}" stroke-width="2.8" fill="none" stroke-linecap="round"/>`;
  } else if (mood === 'shock') {
    brows = ex.map(x => `<path d="M${x - 4} ${eyeY - 9} Q${x} ${eyeY - 12} ${x + 4} ${eyeY - 9}" stroke="${INK}" stroke-width="2.4" fill="none" stroke-linecap="round"/>`).join('');
    mouth = `<ellipse cx="${cx}" cy="${my + 1}" rx="4" ry="5" fill="${INK}"/>`;
  } else if (mood === 'happy') {
    mouth = `<path d="M${cx - 7} ${my - 1} Q${cx} ${my + 7} ${cx + 7} ${my - 1}Z" fill="${INK}"/>`;
  } else if (mood === 'smug') {
    brows = `<path d="M${ex[1] - 4} ${eyeY - 8} L${ex[1] + 4} ${eyeY - 7}" stroke="${INK}" stroke-width="2.4" stroke-linecap="round"/>`;
    mouth = `<path d="M${cx - 6} ${my + 1} Q${cx + 1} ${my + 4} ${cx + 8} ${my - 3}" stroke="${INK}" stroke-width="2.8" fill="none" stroke-linecap="round"/>`;
  } else {
    mouth = `<path d="M${cx - 5} ${my} L${cx + 5} ${my}" stroke="${INK}" stroke-width="2.8" stroke-linecap="round"/>`;
  }
  const blush = mood === 'happy' || mood === 'sad'
    ? ex.map(x => `<ellipse cx="${x + (x < cx ? -3 : 3)}" cy="${eyeY + 8}" rx="4" ry="2.4" fill="#e27c9b" opacity=".45"/>`).join('') : '';
  return brows + eyes + blush + mouth;
}

const CAST = {
  Spinach: {
    color: '#7bbf55', bg: '#dbe8dc', mood: 'sad',
    draw: m => `
      <path d="M49 96 L50 82" stroke="#2f6e2c" stroke-width="4" stroke-linecap="round"/>
      <path d="M50 12 C80 22 86 60 57 84 C52 88 48 88 43 84 C16 60 21 24 50 12Z" fill="#3f8a3a"/>
      <path d="M50 20 C46 40 47 64 50 82" stroke="#2f6e2c" stroke-width="2.4" fill="none"/>
      <ellipse cx="38" cy="34" rx="6" ry="12" fill="#5aa84a" opacity=".6" transform="rotate(25 38 34)"/>
      ${face(50, 48, m, 9)}`,
  },
  Lemon: {
    color: '#f2c81f', bg: '#fbf1c7', mood: 'sad',
    draw: m => `
      <ellipse cx="50" cy="56" rx="36" ry="29" fill="#f2c81f" transform="rotate(-12 50 56)"/>
      <ellipse cx="15" cy="63" rx="6" ry="5" fill="#f2c81f"/><ellipse cx="85" cy="48" rx="6" ry="5" fill="#f2c81f"/>
      <ellipse cx="36" cy="42" rx="12" ry="5" fill="#fff6b0" opacity=".7" transform="rotate(-12 36 42)"/>
      <path d="M62 27 Q76 8 90 16 Q78 34 62 27Z" fill="#4f9d47"/>
      ${face(50, 52, m)}`,
  },
  Yogurt: {
    color: '#cbbfe2', bg: '#e9e2f2', mood: 'meh',
    draw: m => `
      <path d="M24 34 L76 34 L69 88 Q68 92 64 92 L36 92 Q32 92 31 88Z" fill="#f7f3ee"/>
      <path d="M27 50 L73 50 L71 62 L29 62Z" fill="#b8a8d4" opacity=".55"/>
      <rect x="20" y="25" width="60" height="11" rx="4" fill="#b8a8d4"/>
      <path d="M72 25 Q84 14 88 22 Q82 28 76 30Z" fill="#cbbfe2"/>
      ${face(50, 70, m)}`,
  },
  Ketchup: {
    color: '#ff7a6b', bg: '#f4ddd3', mood: 'smug',
    draw: m => `
      <rect x="40" y="6" width="20" height="14" rx="4" fill="#f4efe6"/>
      <path d="M41 20 L59 20 L64 32 L36 32Z" fill="#d8352a"/>
      <rect x="27" y="30" width="46" height="62" rx="15" fill="#d8352a"/>
      <rect x="31" y="48" width="38" height="30" rx="7" fill="#fff3d6"/>
      <rect x="31" y="35" width="6" height="40" rx="3" fill="#fff" opacity=".22"/>
      ${face(50, 59, m, 7)}`,
  },
  Egg: {
    color: '#f3d9a4', bg: '#efc277', mood: 'sad',
    draw: m => `
      <ellipse cx="50" cy="96" rx="26" ry="5" fill="#d9c7a8" opacity=".6"/>
      <path d="M50 10 C72 10 82 44 82 62 C82 82 68 94 50 94 C32 94 18 82 18 62 C18 44 28 10 50 10Z" fill="#fdf8ef"/>
      <path d="M50 94 C68 94 82 82 82 62 C82 56 81 50 79 44 C78 70 66 86 46 88 C40 89 34 88 29 86 C35 91 42 94 50 94Z" fill="#ecdfc8"/>
      <ellipse cx="37" cy="32" rx="6" ry="10" fill="#fff" opacity=".9" transform="rotate(20 37 32)"/>
      ${face(50, 56, m)}`,
  },
  Broccoli: {
    color: '#9fdc74', bg: '#d4e9b8', mood: 'happy',
    draw: m => `
      <path d="M42 60 L40 96 L60 96 L58 60Z" fill="#a7d17f"/>
      <path d="M46 70 L44 96 M54 70 L56 96" stroke="#8fbd68" stroke-width="2"/>
      <circle cx="30" cy="40" r="17" fill="#3f8f3a"/><circle cx="70" cy="40" r="17" fill="#3f8f3a"/>
      <circle cx="50" cy="28" r="20" fill="#4a9e42"/><circle cx="36" cy="56" r="16" fill="#3f8f3a"/>
      <circle cx="64" cy="56" r="16" fill="#3f8f3a"/><circle cx="50" cy="50" r="22" fill="#4a9e42"/>
      <circle cx="42" cy="22" r="5" fill="#5db552" opacity=".8"/><circle cx="24" cy="36" r="4" fill="#5db552" opacity=".8"/>
      ${face(50, 46, m)}`,
  },
  Takeout: {
    color: '#f0a35e', bg: '#f1dcc4', mood: 'happy',
    draw: m => `
      <path d="M38 22 Q50 4 62 22" stroke="#9a93a5" stroke-width="3" fill="none"/>
      <path d="M22 30 L78 30 L70 92 L30 92Z" fill="#fbf7f0"/>
      <path d="M22 30 L34 18 L66 18 L78 30Z" fill="#ece4d6"/>
      <path d="M50 18 L50 30" stroke="#d8cdbb" stroke-width="2"/>
      <path d="M26 40 L74 40" stroke="#d8352a" stroke-width="5"/>
      <rect x="27" y="31" width="6" height="58" rx="3" fill="#fff" opacity=".5"/>
      ${face(50, 60, m)}`,
  },
  Parsley: {
    color: '#7fd99a', bg: '#d3ecd6', mood: 'happy',
    draw: m => `
      <path d="M44 62 L40 96 M50 62 L50 96 M56 62 L60 96" stroke="#3f8f3a" stroke-width="3.5" stroke-linecap="round"/>
      <rect x="40" y="78" width="20" height="7" rx="3" fill="#c96f9b"/>
      <circle cx="30" cy="34" r="15" fill="#3c9a4e"/><circle cx="70" cy="34" r="15" fill="#3c9a4e"/>
      <circle cx="50" cy="22" r="16" fill="#46ad5a"/><circle cx="50" cy="46" r="22" fill="#46ad5a"/>
      <circle cx="28" cy="52" r="11" fill="#3c9a4e"/><circle cx="72" cy="52" r="11" fill="#3c9a4e"/>
      <path d="M40 14 l4 4 M60 14 l-4 4 M20 30 l5 2 M80 30 l-5 2" stroke="#5fc26f" stroke-width="3" stroke-linecap="round"/>
      ${face(50, 44, m)}`,
  },
  'Fridge light': {
    color: '#ffe08a', bg: '#3a3150', mood: 'shock',
    draw: m => `
      <circle cx="50" cy="42" r="40" fill="#ffe08a" opacity=".18"/>
      <circle cx="50" cy="42" r="30" fill="#ffe08a" opacity=".25"/>
      <circle cx="50" cy="42" r="25" fill="#ffe08a"/>
      <path d="M38 62 L62 62 L60 70 L40 70Z" fill="#ffd25a"/>
      <rect x="39" y="70" width="22" height="16" rx="3" fill="#9a93a5"/>
      <path d="M39 75 H61 M39 80 H61" stroke="#6d6578" stroke-width="2"/>
      ${face(50, 40, m)}`,
  },
};

function avatar(name, mood) {
  const c = CAST[name];
  return `<svg viewBox="0 0 100 100"><circle cx="50" cy="50" r="50" fill="${c.bg}"/>
    <g style="clip-path: circle(50px at 50px 50px)">${c.draw(mood || c.mood)}</g></svg>`;
}

function fridgeIcon() {
  return `<svg viewBox="0 0 100 100"><circle cx="50" cy="50" r="50" fill="#9bb4d0"/>
    <rect x="30" y="16" width="40" height="70" rx="8" fill="#f4f6fa"/>
    <path d="M30 44 H70" stroke="#9bb4d0" stroke-width="3"/>
    <rect x="36" y="26" width="4" height="12" rx="2" fill="#9bb4d0"/><rect x="36" y="52" width="4" height="16" rx="2" fill="#9bb4d0"/>
    <rect x="30" y="86" width="6" height="5" rx="1" fill="#6d84a0"/><rect x="64" y="86" width="6" height="5" rx="1" fill="#6d84a0"/></svg>`;
}
