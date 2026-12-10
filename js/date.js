// 날짜 도우미 (기기 시간대 기준).
export function today() {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

// 'YYYY-MM-DD' → 'M/D'
export const shortDate = (date) => (date ? `${+date.slice(5, 7)}/${+date.slice(8, 10)}` : '');
