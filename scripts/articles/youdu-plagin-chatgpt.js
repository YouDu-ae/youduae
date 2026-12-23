module.exports = {
  id: 'youdu-chatgpt-plugin',
  slug: 'youdu-plagin-chatgpt',
  category: 'telegram-news',
  title: {
    ru: 'Мы сделали плагин YouDu для ChatGPT: цены и мастера Дубая прямо в чате',
    en: 'We built a YouDu plugin for ChatGPT: Dubai prices and specialists right in the chat',
  },
  description: {
    ru:
      'Плагин YouDu для ChatGPT называет цены по реальным откликам мастеров, показывает проверенных специалистов Дубая и готовит задание. Рассказываем, зачем мы его сделали. Плагин уже есть в каталоге ChatGPT.',
    en:
      'The YouDu plugin for ChatGPT gives prices from real offers by specialists, shows verified specialists in Dubai and prepares a task. Here is why we built it. The plugin is already in the ChatGPT directory.',
  },
  keywords:
    'YouDu ChatGPT, плагин YouDu для ChatGPT, плагин ChatGPT, ChatGPT Дубай, мастера Дубай, найти мастера в Дубае, цены на ремонт в Дубае, сколько стоит чистка кондиционера в Дубае, YOUDU DIGITAL PORTAL, YouDu plugin, ChatGPT plugin Dubai',
  author: { name: 'Александр Гросс', avatar: '/static/about/team/aleksandr-gross.jpg' },
  readTime: 3,
  featured: true,
  status: 'published',
  image: '/static/blog/youdu-plagin-chatgpt-v2.jpg',
  content: {
    ru: `
<p>Всё больше людей задают бытовые вопросы не поисковику, а ChatGPT: «Сколько стоит почистить кондиционер в Дубае?», «Где найти сантехника?», «Кто соберёт шкаф на этой неделе?». Мы сделали плагин YouDu для ChatGPT, чтобы на такие вопросы отвечали не догадки, а настоящие данные нашей площадки.</p>

<h2>Зачем мы это сделали</h2>
<p>Мы хотим, чтобы найти проверенного исполнителя в Дубае было так же просто, как задать вопрос. Плагин делает именно это:</p>
<ul>
  <li><strong>Честные цены вместо догадок.</strong> ChatGPT берёт диапазон из реальных откликов исполнителей на YouDu за последний год. Например, за чистку и ремонт кондиционеров сейчас обычно просят от&nbsp;500 до&nbsp;2100&nbsp;AED, за сантехнику — от&nbsp;300 до&nbsp;1000&nbsp;AED. Если по какой-то услуге откликов пока мало, ChatGPT так и скажет, а не придумает цифру.</li>
  <li><strong>Проверенные мастера, а не случайные объявления.</strong> Плагин показывает специалистов YouDu с рейтингом и отзывами, а верифицированных платформой YouDu — первыми.</li>
  <li><strong>Задание за пару минут.</strong> Опишите задачу словами или голосом прямо в ChatGPT — и получите ссылку на заполненную форму YouDu. Останется добавить адрес и фото и опубликовать.</li>
  <li><strong>На удобном языке.</strong> Спрашивайте по-русски или по-английски. Это наш первый большой шаг к англоговорящей аудитории ОАЭ.</li>
  <li><strong>Больше заказов для исполнителей.</strong> О YouDu узнают те, кто раньше о нас не слышал.</li>
</ul>

<h2>Как это выглядит</h2>
<p>Вы пишете в ChatGPT: «Капает вода из кондиционера, живу на Bluewaters. Сколько это стоит и кто может приехать на этой неделе?» ChatGPT отвечает, сколько обычно стоит такая работа по данным YouDu, показывает подходящих мастеров и предлагает подготовить задание. Вы соглашаетесь — и получаете ссылку на youdu.ae, где задание уже заполнено.</p>

<h2>Решения остаются за вами</h2>
<ul>
  <li>Плагин ничего не публикует сам: задание публикуете вы, на сайте YouDu, после проверки.</li>
  <li>Он не пишет мастерам и не передаёт им ваши контакты.</li>
  <li>О мастерах он показывает только то, что открыто в их профилях на сайте: имя, рейтинг, отзывы и число выполненных заданий. Телефонов в ответах нет.</li>
  <li>YouDu получает только то, что нужно для запроса: категорию услуги, а если вы готовите задание — его описание.</li>
</ul>

<h2>К какому будущему мы стремимся</h2>
<p>Плагин — только первый шаг. Вот куда мы идём:</p>
<ul>
  <li><strong>Приоритет для верифицированных исполнителей.</strong> Их отклики будут стоять выше откликов непроверенных исполнителей, а чат-боты будут рекомендовать их первыми. Мы уже работаем в этом направлении.</li>
  <li><strong>Англоговорящая аудитория.</strong> Мы уверены, что она будет приходить на YouDu именно через персональные чат-боты: человек спрашивает своего ИИ-ассистента — и находит исполнителя на YouDu.</li>
  <li><strong>Отзывы, которые работают на исполнителя.</strong> Накопленные отзывы должны действительно работать на исполнителей: чем больше хороших отзывов, тем чаще исполнителя рекомендуют. Так на рынке услуг ОАЭ появляется здоровая конкуренция — выигрывает тот, кто работает лучше.</li>
</ul>

<h2>Когда можно попробовать</h2>
<p>Плагин уже в каталоге ChatGPT. Откройте <a href="https://chatgpt.com/plugins/plugin_asdk_app_6b1c553784c481919776b29ffe45252d">страницу плагина YouDu</a> и нажмите «Подключиться» или найдите «YouDu» в разделе плагинов. Как подключить плагин и что он умеет, мы рассказали в новости <a href="/blog/youdu-v-chatgpt">«YouDu теперь в ChatGPT»</a>. Новости — в нашем <a href="https://t.me/youdu_uae">Telegram-канале</a>.</p>
<p>Задание, как и раньше, можно создать <a href="/l/new">на сайте</a> или в <a href="/blog/prilozhenie-youdu-dlya-iphone">приложении для iPhone</a>. Вопросы и идеи присылайте на <a href="/support">youdu.ae/support</a>.</p>
`,
    en: `
<p>More and more people ask ChatGPT, not a search engine, about everyday jobs: "How much does AC cleaning cost in Dubai?", "Where can I find a plumber?", "Who can assemble a wardrobe this week?". We built a YouDu plugin for ChatGPT so that these questions are answered with real data from our marketplace rather than guesses.</p>

<h2>Why we built it</h2>
<p>We want finding a verified specialist in Dubai to be as easy as asking a question. The plugin does exactly that:</p>
<ul>
  <li><strong>Honest prices instead of guesses.</strong> ChatGPT takes the range from real offers specialists made on YouDu over the last year. For example, AC cleaning and repair currently usually costs 500 to 2,100&nbsp;AED, and plumbing 300 to 1,000&nbsp;AED. Where there are still too few offers for a service, ChatGPT says so instead of making up a number.</li>
  <li><strong>Verified specialists, not random ads.</strong> The plugin shows YouDu specialists with their ratings and reviews, and those verified by the YouDu platform come first.</li>
  <li><strong>A task in a couple of minutes.</strong> Describe the job in words or by voice right in ChatGPT and get a link to a filled-in YouDu form. All that is left is to add the address and photos and publish it.</li>
  <li><strong>In your language.</strong> Ask in Russian or in English. This is our first big step towards the English-speaking audience of the UAE.</li>
  <li><strong>More jobs for specialists.</strong> People who had never heard of YouDu will now find us.</li>
</ul>

<h2>What it looks like</h2>
<p>You write to ChatGPT: "My AC is leaking water, I live on Bluewaters. How much will it cost, and who can come this week?" ChatGPT tells you what such a job usually costs according to YouDu, shows suitable specialists and offers to prepare a task. You agree and get a link to youdu.ae with the task already filled in.</p>

<h2>You stay in control</h2>
<ul>
  <li>The plugin never publishes anything by itself: you publish the task on the YouDu website after checking it.</li>
  <li>It does not message specialists or share your contact details with them.</li>
  <li>About specialists, it shows only what is public on their YouDu profiles: name, rating, reviews and the number of completed tasks. Phone numbers are never included.</li>
  <li>YouDu receives only what the request needs: the type of service and, if you prepare a task, its description.</li>
</ul>

<h2>The future we are working towards</h2>
<p>The plugin is only the first step. Here is where we are heading:</p>
<ul>
  <li><strong>Priority for verified specialists.</strong> Their offers will rank above those of unverified specialists, and chatbots will recommend them first. We are already working on this.</li>
  <li><strong>The English-speaking audience.</strong> We are sure it will come to YouDu through personal chatbots: a person asks their AI assistant and finds a specialist on YouDu.</li>
  <li><strong>Reviews that work for specialists.</strong> The reviews specialists collect should really work for them: the more good reviews, the more often a specialist is recommended. This is how healthy competition grows in the UAE services market: whoever works better wins.</li>
</ul>

<h2>When you can try it</h2>
<p>The plugin is already in the ChatGPT directory. Open the <a href="https://chatgpt.com/plugins/plugin_asdk_app_6b1c553784c481919776b29ffe45252d">YouDu plugin page</a> and press Connect, or search for "YouDu" in the plugins section. How to connect it and what it can do is in the news <a href="/blog/youdu-v-chatgpt">"YouDu is now in ChatGPT"</a>. Follow the news in our <a href="https://t.me/youdu_uae">Telegram channel</a>.</p>
<p>You can create a task as usual <a href="/l/new">on the website</a> or in the <a href="/blog/prilozhenie-youdu-dlya-iphone">iPhone app</a>. Send your questions and ideas to <a href="/support">youdu.ae/support</a>.</p>
`,
  },
};
