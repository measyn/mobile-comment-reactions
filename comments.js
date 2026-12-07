const examples = [
  ['Марина Алексеева', 'Курица с яблоками — любимое блюдо у нас дома. Беру кислые, тогда вкус ярче.'],
  ['Антон Власов', 'Каждый раз думаю, что натёр слишком много картошки. А потом всё исчезает со стола.'],
  ['Ольга Белова', 'Подскажите, а чеснок кто-нибудь добавляет?'],
  ['Дарья Миронова', 'У бабушки драники были тонкие, почти прозрачные по краям. Хрустели так, что на кухню сбегались все.'],
  ['Илья Кузнецов', 'Вот теперь понятно, что будет сегодня на ужин.'],
  ['Кира Романова', 'Мне больше всего нравится со сметаной и зелёным луком.'],
  ['Сергей Орлов', 'На чугунной сковороде получается совсем другая корочка.'],
  ['Инна Соколова', 'Спасла рецепт, спасибо!'],
  ['Тамара Фёдорова', 'У нас вместо яблок иногда кладут айву. Аромат на весь дом.'],
  ['Алексей Осипов', 'Главное первую партию успеть попробовать, пока никто не видит.'],
  ['Надежда Крылова', 'В детстве всегда просила оставить пару штук на завтрак. Холодные тоже вкусные.'],
  ['Яна Семёнова', 'Вот это румяная корочка!'],
  ['Павел Егоров', 'Попробовал на крупной тёрке. Вышло хорошо, но переворачивать сложнее.'],
  ['Лена Гусева', 'А если картошка совсем молодая, её сначала отжимать?'],
  ['Юлия Волкова', 'Готовили в воскресенье с детьми. Пока я жарила, они уже поставили на стол сметану и тарелки.'],
  ['Михаил Козлов', 'Сковородку лучше сначала хорошо разогреть. Тогда ничего не прилипает.'],
  ['Вера Сидорова', 'Класс, наконец нашла этот рецепт!'],
  ['Настя Морозова', 'Мне нравится, когда в середине мягко, а по краям похрустывает.'],
  ['Ирина Андреева', 'Яблоки из-под курицы съедаю первыми. Они столько сока впитывают!'],
  ['Егор Макаров', 'Мы сверху кладём немного жареного лука.'],
  ['Саша Зайцева', 'На фото почти как у мамы. Даже запах вспомнился.'],
  ['Роман Новиков', 'Сколько запекали курицу? У меня яблоки обычно успевают развалиться.'],
  ['Виктория Павлова', 'Как раз купила антоновку на рынке. Попробую на выходных.'],
  ['Артём Назаров', 'Я бы добавил рядом огурцы и укроп. И можно звать всех к столу.'],
  ['Татьяна Сергеева', 'Идеальный обед после прогулки.'],
  ['Денис Захаров', 'Проверил с рисовой мукой. Чуть суше, зато получилась отличная корочка.'],
  ['Лидия Громова', 'Натираю лук вместе с картошкой, чтобы она не успевала темнеть.'],
  ['Полина Дмитриева', 'Открыла комментарии на минутку и теперь хочу приготовить половину советов.'],
  ['Алина Васильева', 'Кстати, из духовки остатки тоже хорошо разогреваются.'],
  ['Никита Баранов', 'Давно искал, что сделать с кислыми яблоками. Теперь знаю.'],
  ['Екатерина Лебедева', 'Мои дети называют их картофельными блинчиками. И просят самые маленькие, с хрустящей полоской вокруг.'],
  ['Степан Ильин', 'Со сметаной или просто с солью? Я за второй вариант.'],
  ['Алёна Ковалёва', 'Хороший совет с протеином. Интересно, получится ли без вкусовых добавок?'],
  ['Олег Фомин', 'Почитал комментарии и поставил сковороду греться.'],
  ['Анна Борисова', 'У моей бабушки рядом всегда была миска с холодной сметаной. Как раз вспомнила эту картинку.'],
  ['Глеб Тимофеев', 'До духовки дело не дошло, яблоки съели так. Завтра дубль два.'],
];

function shuffled(items) {
  const result = [...items];
  for (let last = result.length - 1; last > 0; last--) {
    const random = Math.floor(Math.random() * (last + 1));
    [result[last], result[random]] = [result[random], result[last]];
  }
  return result;
}

export function appendDemoComments(container, template, effects) {
  const fragment = document.createDocumentFragment();
  const effectOrder = shuffled(effects);
  let decorated = 0;
  shuffled(examples).forEach(([author, text], index) => {
    const comment = template.content.firstElementChild.cloneNode(true);
    const avatar = comment.querySelector('.demo-avatar');
    avatar.textContent = author.split(' ').map(word => word[0]).join('');
    avatar.style.setProperty('--avatar-hue', String((index * 137) % 360));
    comment.querySelector('strong').textContent = author;
    const timestamp = comment.querySelector('time');
    timestamp.dateTime = `12:${String(47 - index).padStart(2, '0')}`;
    timestamp.textContent = timestamp.dateTime;
    comment.querySelector('p').textContent = text;
    comment.querySelector('[data-reply]').dataset.reply = author.split(' ')[0];

    if (index % 3 !== 1) {
      const effect = effectOrder[decorated++ % effectOrder.length];
      comment.classList.add('featured');
      comment.dataset.effect = effect.id;
      comment.dataset.playback = 'idle';
      const bubble = comment.querySelector('.comment-content');
      bubble.classList.add('featured-bubble');

      const animation = document.createElement('div');
      animation.className = 'animation';
      animation.setAttribute('aria-hidden', 'true');
      const badge = document.createElement('button');
      badge.className = 'reaction-badge';
      badge.type = 'button';
      badge.hidden = true;
      badge.setAttribute('aria-label', 'Повторить эффект по эмодзи');
      const icon = document.createElement('img');
      icon.width = 44;
      icon.height = 44;
      icon.alt = '';
      icon.src = effect.icon;
      const emojiAnimation = document.createElement('span');
      emojiAnimation.className = 'emoji-animation';
      emojiAnimation.setAttribute('aria-hidden', 'true');
      badge.append(icon, emojiAnimation);
      bubble.prepend(animation, badge);
      bubble.querySelector('.reaction-replay').hidden = false;
    }
    fragment.append(comment);
  });
  container.append(fragment);
}
