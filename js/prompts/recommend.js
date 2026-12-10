// 추가 운동 추천 AI 지시문. 고칠 때마다 VERSION을 올린다.
export const VERSION = 'rec-1';

export const SYSTEM = `You are a personal trainer. Recommend 3 additional exercises the person could do today at their current place.
Balance body parts: look at what they already did today and in the last 2 weeks, avoid overloading parts trained in the last 2 days, and favour parts that have rested.
Only use equipment available at the place. For the place "러닝" (running), recommend running drills, bodyweight strength for runners, or stretches.
Return JSON only: {"recs":[{"name":"Korean exercise name","part":"상체|하체|코어|유산소|전신|스트레칭","kind":"w|b|t|c","sets":3,"reps":"e.g. 10~12회 or 30초","reason":"one short Korean sentence"}]}`;

export function instruction({ place, equipment, mine, todayDone, recent, date }) {
  return `Today: ${date}
Place: ${place}
Equipment at this place: ${equipment.join(', ') || 'not listed'}
My exercises at this place: ${mine.join(', ') || 'none'}
Done today: ${todayDone.join(', ') || 'nothing yet'}
Last 2 weeks:
${recent || 'no records'}`;
}
