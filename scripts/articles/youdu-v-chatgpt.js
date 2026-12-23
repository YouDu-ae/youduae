module.exports = {
  id: 'youdu-in-chatgpt',
  slug: 'youdu-v-chatgpt',
  category: 'telegram-news',
  title: {
    ru: 'YouDu теперь в ChatGPT: цены и исполнители Дубая прямо в чате',
    en: 'YouDu is now in ChatGPT: Dubai prices and specialists right in the chat',
  },
  description: {
    ru:
      'Плагин YouDu появился в каталоге ChatGPT. Рассказываем, что он умеет, как его подключить и как исполнителям попасть в рекомендации ChatGPT.',
    en:
      'The YouDu plugin is now in the ChatGPT directory. Here is what it can do, how to connect it and how specialists can get recommended by ChatGPT.',
  },
  keywords:
    'YouDu ChatGPT, плагин YouDu, YouDu в ChatGPT, ChatGPT Дубай, найти исполнителя в Дубае, цены на услуги в Дубае, сколько стоит чистка кондиционера в Дубае, YouDu plugin, ChatGPT plugin Dubai',
  author: { name: 'Александр Гросс', avatar: '/static/about/team/aleksandr-gross.jpg' },
  readTime: 2,
  featured: true,
  status: 'published',
  image: '/static/blog/youdu-v-chatgpt.jpg',
  content: {
    ru: `
<p>Плагин YouDu появился в каталоге ChatGPT. Теперь ChatGPT отвечает на бытовые вопросы о Дубае по реальным данным нашей площадки: сколько обычно стоит работа, кто может её сделать и как быстро оформить задание. Плагин доступен пользователям ChatGPT в ОАЭ.</p>

<h2>Что умеет плагин</h2>
<ul>
  <li><strong>Называет обычную цену.</strong> Спросите: «Сколько стоит почистить кондиционер в Дубае?» ChatGPT ответит по откликам исполнителей на YouDu за последний год. Сейчас за чистку и ремонт кондиционеров обычно просят от&nbsp;500 до&nbsp;2100&nbsp;AED. Если откликов по услуге мало, ChatGPT так и скажет, а не придумает цифру.</li>
  <li><strong>Находит исполнителей.</strong> Напишите: «Найди, кто хорошо почистит кондиционер», и получите список исполнителей YouDu с рейтингом, отзывами, числом выполненных заданий и ссылкой на профиль. Проверенные исполнители — первыми.</li>
  <li><strong>Готовит задание.</strong> Опишите задачу словами или голосом, и ChatGPT даст ссылку на форму YouDu, где всё уже заполнено. Останется добавить адрес и фото и опубликовать.</li>
  <li><strong>Понимает по-русски и по-английски.</strong> Спрашивайте так, как вам удобно.</li>
</ul>

<h2>Как это выглядит</h2>
<p>Ниже — реальные ответы ChatGPT с подключённым плагином YouDu. Имена и рейтинги на скриншотах — те, что ChatGPT показал в этих запросах.</p>
<p>Запрос: «Покажи, кто лучший электрик в Дубае? Мне нужно повесить люстру».</p>
<img src="/static/blog/content/youdu-chatgpt-electrician.jpg" alt="Ответ ChatGPT со списком электриков YouDu: имя, рейтинг, отзывы и ссылка на профиль" />
<p>Запрос: «Найди, кто завтра почистит 4 кондиционера на квартире. Локация Creek Harbour».</p>
<img src="/static/blog/content/youdu-chatgpt-ac.jpg" alt="Ответ ChatGPT со специалистами YouDu по кондиционерам" />
<p>В том же разговоре ChatGPT назвал обычную цену по откликам YouDu и подготовил задание. На скриншоте ChatGPT подписал цену «за 4 кондиционера»: плагин даёт обычный диапазон по похожим задачам, а не смету именно на четыре блока. Рядом ChatGPT может показать и другие источники из интернета. Задание публикуете вы: кнопка только открывает заполненную форму на YouDu.</p>
<img src="/static/blog/content/youdu-chatgpt-price.jpg" alt="Ответ ChatGPT с ценой YouDu 500–2100 AED и кнопкой открыть подготовленное задание" />
<p>Запрос: «Посоветуй хорошего сантехника в Дубае».</p>
<img src="/static/blog/content/youdu-chatgpt-plumber.jpg" alt="Ответ ChatGPT с сантехниками YouDu" />

<h2>Чего плагин не делает</h2>
<p>Он ничего не публикует сам, не передаёт телефоны исполнителей и не принимает оплату. Задание публикуете вы на youdu.ae, а исполнителя выбираете по откликам, как обычно.</p>

<h2>Как подключить</h2>
<p>Откройте <a href="https://chatgpt.com/plugins/plugin_asdk_app_6b1c553784c481919776b29ffe45252d">страницу плагина YouDu в каталоге ChatGPT</a> и нажмите «Подключиться». Или в ChatGPT откройте раздел плагинов и найдите YouDu. Дальше просто задавайте вопросы или упомяните @YouDu в сообщении, чтобы ChatGPT точно обратился к нашим данным.</p>

<h2>Исполнителям: как попасть в рекомендации</h2>
<p>ChatGPT показывает только тех исполнителей, кто дал согласие на рекомендации с помощью ИИ. Включить его можно за минуту в <a href="/profile-settings">настройках профиля</a> на сайте. В ChatGPT попадут только имя, рейтинг, отзывы, число выполненных заданий и ссылка на профиль. Телефон и e-mail не передаются.</p>

<p>Зачем мы сделали плагин и к чему стремимся, читайте в статье <a href="/blog/youdu-plagin-chatgpt">«Мы сделали плагин YouDu для ChatGPT»</a>. Новости — в нашем <a href="https://t.me/youdu_uae">Telegram-канале</a>.</p>
`,
    en: `
<p>The YouDu plugin is now in the ChatGPT directory. ChatGPT now answers everyday questions about Dubai with real data from our marketplace: what a job usually costs, who can do it and how to post a task quickly. The plugin is available to ChatGPT users in the UAE.</p>

<h2>What the plugin can do</h2>
<ul>
  <li><strong>Names the usual price.</strong> Ask "How much does AC cleaning cost in Dubai?" and ChatGPT answers from the offers specialists made on YouDu over the last year. AC cleaning and repair currently usually costs 500 to 2,100&nbsp;AED. Where there are still too few offers for a service, ChatGPT says so instead of making up a number.</li>
  <li><strong>Finds specialists.</strong> Write "Find someone good to clean my AC" and get a list of YouDu specialists with their rating, reviews, completed tasks and a link to their profile. Verified specialists come first.</li>
  <li><strong>Prepares a task.</strong> Describe the job in words or by voice and ChatGPT gives you a link to a YouDu form that is already filled in. All that is left is to add the address and photos and publish it.</li>
  <li><strong>Speaks Russian and English.</strong> Ask in whichever language suits you.</li>
</ul>

<h2>What it looks like</h2>
<p>Below are real ChatGPT answers with the YouDu plugin connected. The names and ratings on the screenshots are the ones ChatGPT showed for these requests.</p>
<p>Request: "Show me the best electrician in Dubai. I need a chandelier hung."</p>
<img src="/static/blog/content/youdu-chatgpt-electrician.jpg" alt="ChatGPT answer listing YouDu electricians with name, rating, reviews and a profile link" />
<p>Request: "Find someone who can clean 4 AC units in my apartment tomorrow. Location Creek Harbour."</p>
<img src="/static/blog/content/youdu-chatgpt-ac.jpg" alt="ChatGPT answer listing YouDu AC specialists" />
<p>In the same conversation ChatGPT named the usual price from YouDu offers and prepared a task. On the screenshot ChatGPT labelled the price "for 4 AC units": the plugin gives the usual range for similar jobs, not a quote for four units. ChatGPT may also show other sources from the web. You publish the task yourself: the button only opens the filled-in form on YouDu.</p>
<img src="/static/blog/content/youdu-chatgpt-price.jpg" alt="ChatGPT answer with the YouDu price of 500–2100 AED and a button to open the prepared task" />
<p>Request: "Recommend a good plumber in Dubai."</p>
<img src="/static/blog/content/youdu-chatgpt-plumber.jpg" alt="ChatGPT answer listing YouDu plumbers" />

<h2>What the plugin does not do</h2>
<p>It never publishes anything by itself, never shares specialists' phone numbers and takes no payments. You publish the task on youdu.ae and choose a specialist by their offers, as usual.</p>

<h2>How to connect it</h2>
<p>Open the <a href="https://chatgpt.com/plugins/plugin_asdk_app_6b1c553784c481919776b29ffe45252d">YouDu plugin page in the ChatGPT directory</a> and press Connect. Or open the plugins section in ChatGPT and search for YouDu. Then just ask your questions, or mention @YouDu in a message to make sure ChatGPT uses our data.</p>

<h2>For specialists: how to get recommended</h2>
<p>ChatGPT shows only specialists who agreed to be recommended with AI. You can switch this on in a minute in your <a href="/profile-settings">profile settings</a> on the website. ChatGPT receives only your name, rating, reviews, number of completed tasks and a link to your profile. Your phone number and e-mail are never shared.</p>

<p>Why we built the plugin and where we are heading is in the article <a href="/blog/youdu-plagin-chatgpt">"We built a YouDu plugin for ChatGPT"</a>. Follow the news in our <a href="https://t.me/youdu_uae">Telegram channel</a>.</p>
`,
  },
};
