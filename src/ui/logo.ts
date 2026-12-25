/** Felt-letter wordmark: each letter is cut from its own cloth and sewn down. */
export function logo(): string {
  const word = 'Stitchling';
  const adv = [92, 66, 46, 66, 82, 86, 44, 46, 88, 84];
  const cloth = ['#ee6a4d', '#f0ae2d', '#2b9a9a', '#b79ad0', '#ee6a4d', '#7fa544', '#f0ae2d', '#f3a2b0', '#2b9a9a', '#ee6a4d'];
  const tilt = [-5, 3, -3, 4, -2, 3, -4, 5, -3, 4];
  const drop = [4, -5, 3, -2, 5, -4, 2, -5, 4, -3];
  let x = 34;
  const letters = [...word].map((ch, i) => {
    const cx = x + adv[i] / 2;
    x += adv[i];
    const at = `x="${cx}" y="${150 + drop[i]}" transform="rotate(${tilt[i]} ${cx} 110)"`;
    return (
      `<text ${at} fill="#2b2230" stroke="#2b2230" stroke-width="26" stroke-linejoin="round" dy="5">${ch}</text>` +
      `<g data-top><text ${at} fill="#f6ead2" stroke="#f6ead2" stroke-width="15" stroke-linejoin="round">${ch}</text>` +
      `<text ${at} fill="${cloth[i]}">${ch}</text>` +
      `<text ${at} fill="none" stroke="#fffaf0" stroke-width="2.400" stroke-dasharray="6 5" stroke-linecap="round" opacity=".9" style="paint-order:stroke" >${ch}</text></g>`
    );
  });
  // Dark backing first, so one letter's outline never covers its neighbour.
  const back = letters.map((l) => l.slice(0, l.indexOf('<g data-top>'))).join('');
  const front = letters.map((l) => l.slice(l.indexOf('<g data-top>'))).join('');
  return `<svg viewBox="0 0 768 196" role="img" aria-hidden="true" font-family="Chewy" font-size="164" text-anchor="middle">${back}${front}</svg>`;
}
