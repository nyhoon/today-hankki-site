const meals = [
  { name: '파달걀볶음밥', needs: ['달걀', '대파', '밥'], seasonings: '식용유, 간장', steps: '대파를 기름에 먼저 볶고 달걀을 넣어 익혀요. 밥을 풀어 넣고 간장으로 간해요.' },
  { name: '두부 간장조림', needs: ['두부', '양파'], seasonings: '식용유, 간장', steps: '두부를 도톰하게 썰어 앞뒤를 굽고 채 썬 양파를 넣어요. 간장 1큰술과 물 3큰술을 넣고 졸여요.' },
  { name: '감자채볶음', needs: ['감자', '양파'], seasonings: '식용유, 소금', steps: '감자를 가늘게 채 썰어 먼저 볶아요. 양파를 넣고 감자가 익을 때까지 볶은 뒤 소금으로 간해요.' },
  { name: '양배추 달걀전', needs: ['양배추', '달걀'], seasonings: '식용유, 소금', steps: '양배추를 가늘게 채 썰고 풀어 놓은 달걀과 소금을 섞어요. 중약불에서 작게 떠 올려 앞뒤로 익혀요.' },
  { name: '두부김치', needs: ['두부', '김치'], seasonings: '식용유', steps: '두부는 데쳐서 먹기 좋게 썰어요. 잘게 썬 김치를 기름에 볶아 두부에 곁들여요.' },
  { name: '김치볶음밥', needs: ['김치', '밥'], seasonings: '식용유', steps: '잘게 썬 김치를 먼저 볶고 밥을 넣어 김치 양념이 골고루 섞이게 볶아요.' },
  { name: '대파 달걀부침', needs: ['대파', '달걀'], seasonings: '식용유, 소금', steps: '송송 썬 대파를 달걀 두 알과 섞고 소금으로 간해요. 팬에 얇게 펴서 앞뒤로 익혀요.' },
  { name: '노릇한 두부구이', needs: ['두부'], seasonings: '식용유, 소금', steps: '두부를 도톰하게 썰고 물기를 닦아요. 소금을 조금 뿌리고 팬에 앞뒤를 노릇하게 구워요.' },
];

const choices = document.querySelector('#ingredient-choices');
const status = document.querySelector('#menu-status');
const results = document.querySelector('#menu-results');
const next = document.querySelector('#menu-next');
const selected = new Set();

function renderMeals() {
  const matches = meals
    .map(meal => ({ ...meal, missing: meal.needs.filter(ingredient => !selected.has(ingredient)) }))
    .filter(meal => meal.missing.length < meal.needs.length)
    .sort((a, b) => a.missing.length - b.missing.length || b.needs.length - a.needs.length)
    .slice(0, 3);

  status.textContent = selected.size
    ? `재료 ${selected.size}개 선택 · 추천 메뉴 ${matches.length}개`
    : '재료를 하나 이상 고르면 메뉴가 나와요.';
  results.replaceChildren();
  results.hidden = !matches.length;
  next.hidden = !matches.length;

  for (const meal of matches) {
    const card = document.createElement('li');
    const title = document.createElement('h3');
    title.textContent = meal.name;
    const ingredients = document.createElement('p');
    ingredients.className = 'meal-ingredients';
    ingredients.textContent = meal.missing.length
      ? `더 필요한 재료: ${meal.missing.join(', ')}`
      : '주재료가 모두 있어요';
    const seasonings = document.createElement('p');
    seasonings.textContent = `기본 양념: ${meal.seasonings}`;
    const steps = document.createElement('p');
    steps.textContent = meal.steps;
    card.append(title, ingredients, seasonings, steps);
    results.append(card);
  }
}

for (const button of choices.querySelectorAll('button')) {
  button.addEventListener('click', () => {
    const ingredient = button.textContent;
    if (!selected.delete(ingredient)) selected.add(ingredient);
    button.setAttribute('aria-pressed', String(selected.has(ingredient)));
    renderMeals();
  });
}

choices.hidden = false;
status.hidden = false;
renderMeals();
