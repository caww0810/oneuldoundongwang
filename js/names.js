// 같은 재료인지 볼 때: 띄어쓰기·괄호 속 설명·대소문자를 무시 ("양배추 (채 썬 것)" = "양배추") (D37)
export const sameKey = (name) => String(name || '').replace(/\([^)]*\)/g, '').replace(/\s+/g, '').toLowerCase();
