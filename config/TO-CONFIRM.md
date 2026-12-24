# To confirm with the doctor

Generated from `config/site.yaml` by `npm run to-confirm`; do not edit by hand. A test fails when
this file is out of date. `npm run release-check` refuses to pass until every sample value is
replaced and every class 1 and class 2 value is marked `confirmed: true` (R5).

## Sample values

Stand-ins that must be replaced before the site is published.

| Key | Value now | Source |
|---|---|---|
| `links.linkedin` | `https://www.linkedin.com/in/REPLACE-ME` | changes/cr-1/request.md item cr-1-14: placeholder until the doctor gives the address |

## Not yet confirmed (class 1 and class 2)

Shown on the site now; each needs the doctor to confirm it.

| Key | Value now | Source |
|---|---|---|
| `doctor.name` | `{"fa":"دکتر احمدعلی فردوسی","en":"Dr Ahmadali Ferdousi","ar":"الدكتور أحمد علي فردوسي","tg":"Духтур Аҳмадалӣ Фирдавсӣ"}` | 00-brief.md; business-plan.md section 9 item 1; changes/cr-4/request.md item cr-4-1 (the Latin name) |
| `doctor.other_spellings` | `["Ahmad Ali Ferdosi"]` | research/doctor-profile-second-pass.md; business-plan.md section 9 item 1; marketing-plan.md decision 54 (cr-4: the old Latin spelling is dropped) |
| `doctor.posts` | `[{"fa":"عضو هیئت علمی دانشگاه علوم پزشکی شهید بهشتی","en":"Faculty member, Shahid Beheshti University of Medical Sciences","ar":"عضو الهيئة التدريسية في جامعة الشهيد بهشتي للعلوم الطبية","tg":"Узви ҳайати илмии Донишгоҳи улуми тиббии Шаҳид Беҳиштӣ"},{"fa":"جراح بیمارستان چشم‌پزشکی نگاه","en":"Surgeon at Negah Eye Hospital","ar":"جرّاح في مستشفى نگاه للعيون","tg":"Ҷарроҳи беморхонаи чашми «Нигоҳ»"}]` | marketing-plan.md section 3 message 2; business-plan.md section 9 items 4 and 5 |
| `doctor.training` | `[{"fa":"متولد ۱۳۳۸ در بادرود، استان اصفهان","en":"Born in 1959 in Badrud, Isfahan Province","ar":"وُلد عام 1959 في بادرود، محافظة أصفهان","tg":"Соли 1959 дар Бодруд, вилояти Исфаҳон таваллуд шудааст"},{"fa":"دبیرستان در کاشان","en":"School in Kashan","ar":"الدراسة الثانوية في كاشان","tg":"Мактаби миёна дар Кошон"},{"fa":"دکترای پزشکی، دانشگاه علوم پزشکی اصفهان","en":"Medical degree, Isfahan University of Medical Sciences","ar":"شهادة الطب، جامعة أصفهان للعلوم الطبية","tg":"Дипломи духтурӣ, Донишгоҳи улуми тиббии Исфаҳон"},{"fa":"فلوشیپ اربیت و پلاستیک، دانشگاه علوم پزشکی شهید بهشتی","en":"Orbit & Plastic Fellowship, Shahid Beheshti University of Medical Sciences","ar":"زمالة في جراحة محجر العين والجراحة الترميمية للعين، جامعة الشهيد بهشتي للعلوم الطبية","tg":"Феллоушип дар ҷарроҳии орбита ва ҷарроҳии пластикии чашм, Донишгоҳи улуми тиббии Шаҳид Беҳиштӣ"}]` | 01-scope.md change 5; changes/cr-1/request.md item cr-1-3 (fellowship entry) |
| `doctor.personal_note` | `{"fa":"به موسیقی سنتی ایرانی، طبیعت، باغبانی و مستندهای تاریخی ایران علاقه دارد و بیشتر وقت آزادش را با خانواده‌اش می‌گذراند.","en":"He enjoys traditional Iranian music, nature, gardening and historical documentaries about Iran, and spends most of his free time with his family.","ar":"يحب الموسيقى الإيرانية التقليدية والطبيعة والبستنة والأفلام الوثائقية عن تاريخ إيران، ويقضي معظم وقت فراغه مع عائلته.","tg":"Ӯ мусиқии анъанавии эронӣ, табиат, боғдорӣ ва филмҳои мустанади таърихи Эронро дӯст медорад ва бештари вақти холии худро бо оилааш мегузаронад."}` | 01-scope.md change 4 |
| `doctor.approach_line` | `{"fa":"جراحی‌های دکتر فردوسی هم به کارِ چشم و پلک توجه دارد و هم به ظاهرِ آن.","en":"His operations care for both how the eyes and eyelids work and how they appear.","ar":"تهتم عمليات الدكتور فردوسي بعمل العينين والجفون وبمظهرها معًا.","tg":"Ҷарроҳиҳои духтур Фирдавсӣ ҳам ба кори чашм ва пилк ва ҳам ба намуди онҳо таваҷҷуҳ доранд."}` | changes/cr-1/request.md item cr-1-2; content/messages.md (Change request cr-1) |
| `office.office_line` | `{"fa":"تهران، خیابان شریعتی، بین ظفر و میرداماد","en":"Shariati St, Tehran, Iran","ar":"طهران، شارع شريعتي، إيران","tg":"Теҳрон, хиёбони Шариатӣ, Эрон"}` | marketing-plan.md section 3 message 3 |
| `office.coordinates` | `{"lat":35.76342180918459,"lng":51.444962346314256}` | 01-scope.md change 3 |
| `office.map_links` | `{"google":"https://maps.app.goo.gl/ctnFoHr6AJNbm7JB8","neshan":"https://neshan.org/maps/@{lat},{lng},17.0z","balad":"https://balad.ir/location?latitude={lat}&longitude={lng}&zoom=17"}` | 01-scope.md change 3 (google); research/clinic-location-and-map-links.md (neshan, balad: undocumented formats) |
| `office.map_links_on` | `true` | R6; business-plan.md section 9 item 14 |
| `office.location_line` | `{"fa":"از خیابان شریعتی وارد خیابان زیبا (کودکان میناب) شوید. ساختمان پلاک ۵۸ در ضلع جنوبی آن است، دست راست وقتی از شریعتی می‌آیید، و نام دکتر فردوسی روی تابلوی بالای ورودی است.","en":"From Shariati St, turn into Ziba St (Koodakan-e Minab). No. 58 is on its south side, on your right as you come from Shariati St, with Dr Ferdousi's name on the panel above the entrance.","ar":"من شارع شريعتي ادخل شارع زيبا (كودكان ميناب). المبنى رقم 58 على جانبه الجنوبي، على يمينك وأنت قادم من شارع شريعتي، واسم الدكتور فردوسي على اللوحة فوق المدخل.","tg":"Аз хиёбони Шариатӣ ба кӯчаи Зибо (Кӯдакони Минаб) гардед. Бинои рақами 58 дар тарафи ҷанубии он аст, дар тарафи рости шумо, вақте ки аз хиёбони Шариатӣ меоед, ва номи духтур Фирдавсӣ дар лавҳаи болои даромадгоҳ навишта шудааст."}` | changes/cr-2/request.md item cr-2-4a; content/messages.md (Change request cr-2, English corrected in cr-4); R14 |
| `office.services` | `[{"id":"glasses","name":{"fa":"تجویز عینک","en":"Prescriptions for glasses","ar":"وصف النظارات","tg":"Таъйини айнак"}},{"id":"contact-lenses","name":{"fa":"تجویز لنز تماسی","en":"Prescriptions for contact lenses","ar":"وصف العدسات اللاصقة","tg":"Таъйини линзаҳои контактӣ"}},{"id":"botox","name":{"fa":"تزریق بوتاکس","en":"Botox (botulinum toxin) injection","ar":"حقن البوتوكس (توكسين البوتولينوم)","tg":"Сӯзандоруи ботокс (токсини ботулинум)"}}]` | changes/cr-1/request.md item cr-1-13; R14a; content/messages.md (Change request cr-1) |
| `office.optometrist.line` | `{"fa":"بینایی‌سنج (اپتومتریست) مطب در معاینه‌ها به دکتر فردوسی کمک می‌کند و برخی معاینه‌های دیگر چشم را هم انجام می‌دهد. برای پرسیدن دربارهٔ این معاینه‌ها، یا هر پرسش دیگری، با مطب تماس بگیرید.","en":"The office's optometrist assists Dr Ferdousi in examinations and also does some other eye examinations. To ask about these, or with any other question, phone the office.","ar":"يساعد أخصائي البصريات في العيادة الدكتور فردوسي في الفحوص، ويُجري أيضًا بعض فحوص العين الأخرى. للسؤال عن هذه الفحوص أو عن أي أمر آخر، اتصل بالعيادة.","tg":"Оптометристи кабинет дар муоинаҳо ба духтур Фирдавсӣ кӯмак мекунад ва баъзе муоинаҳои дигари чашмро низ анҷом медиҳад. Барои пурсидан дар бораи ин муоинаҳо ё бо ҳар саволи дигар ба кабинет занг занед."}` | changes/cr-4/request.md item cr-4-10; R14b; content/messages.md (Change request cr-4, message 14); content/to-confirm.md item 82 (the examinations) |
| `office.languages_line` | `{"ar":"لغة العيادة هي الفارسية.","tg":"Дар кабинет бо забони форсӣ гап мезананд."}` | changes/cr-2/request.md item cr-2-5; R44; business-plan.md section 9 item 11 |
| `hours.days` | `["sat","mon","wed"]` | 00-brief.md; business-plan.md section 9 item 7 |
| `booking.slot_minutes` | `15` | business-plan.md section 4 C; business-plan.md section 9 item 10 |
| `booking.days_ahead` | `45` | business-plan.md section 4 C; business-plan.md section 9 item 10 |
| `booking.hours_before` | `2` | business-plan.md section 4 C; business-plan.md section 9 item 10 |
| `booking.per_number` | `2` | R26 |
| `booking.daily_booking_ceiling` | `24` | R26a |
| `booking.daily_request_ceiling` | `40` | manager decision for the build, 2026-12-08 (architecture section 7) |
| `booking.per_client_hour` | `30` | R26; openapi.yaml rule 14 |
| `booking.retention_months` | `6` | R37; a request never closed is deleted this many months after arrival (manager decision, 2026-12-08) |
| `booking.request_promise` | `{"fa":"مطب در یکی از دو روز کاری بعدی با شما تماس می‌گیرد.","en":"The office will phone you on one of its next two working days."}` | R23; business-plan.md section 9 item 11; Persian and English only (cr-2, manager decision 5) |
| `booking.abroad_answer` | `{"fa":"مطب در روزهای کاری خود پاسخ می‌دهد.","en":"The office answers on its working days.","ar":"ترد العيادة في أيام عملها.","tg":"Кабинет дар рӯзҳои кории худ ҷавоб медиҳад."}` | R15; business-plan.md section 9 item 11 |
| `booking.abroad_ticket_line` | `{"fa":"برای دیدن این‌که این نوبت هنوز برقرار است، «پیگیری نوبت» را نگاه کنید.","en":"To see whether this time still stands, look at 'Check a booking'.","ar":"لمعرفة ما إذا كان هذا الموعد لا يزال قائمًا، افتح «متابعة الحجز».","tg":"Барои донистани он ки ин вақт ҳанӯз боқист, «Санҷиши сабт»-ро нигаред."}` | R22; changes/cr-1/request.md item cr-1-11; content/messages.md (Change request cr-1) |
| `booking.abroad_pointer` | `{"fa":"خارج از ایران زندگی می‌کنید؟ مشخصات خود را در صفحهٔ بیماران خارج از ایران بفرستید.","en":"Living outside Iran? Send your details on the page for patients abroad.","ar":"تعيش خارج إيران؟ أرسل بياناتك في صفحة المرضى من خارج إيران.","tg":"Берун аз Эрон зиндагӣ мекунед? Маълумоти худро дар саҳифаи беморони берун аз Эрон фиристед."}` | R23; marketing-plan.md section 3, two lines for people abroad |
| `booking.paused_line` | `{"fa":"نوبت‌گیری اینترنتی برای امروز متوقف شده است. شماره‌تان را بگذارید یا با مطب تماس بگیرید.","en":"Online booking is paused for today. Leave your number or phone the office.","ar":"الحجز عبر الإنترنت متوقف لهذا اليوم. اتصل بالعيادة.","tg":"Сабти онлайн барои имрӯз қатъ шудааст. Ба кабинет занг занед."}` | R26a; content/messages.md (Change request cr-2: ar and tg shortened, no request form) |
| `abroad.form_on` | `true` | R15a; business-plan.md section 9 item 11 |
| `abroad.ways` | `["call"]` | R15; business-plan.md section 9 item 11 |
| `abroad.removed_countries` | `["IL"]` | R15; business-plan.md section 9 item 20; 01-scope.md constraint of 2026-12-13 (nothing related to Israel), bug cr-2-sit1-pen-01 |
| `abroad.countries_first` | `{"ar":["IQ","SA","KW","AE","QA","BH","OM"],"tg":["TJ"]}` | changes/cr-2/request.md item cr-2-5; R45 |
| `first_language.persian_if_listed` | `true` | changes/cr-4/request.md item cr-4-7, user decision 3; R1a; MK-23; build/manager-decisions.md cr-4 decision 3 (provisional, the question is with the user) |
| `menu.show_topics` | `true` | changes/cr-4/request.md item cr-4-2; R6b; BA-25 |
| `dushanbe.place` | `{"fa":"کلینیک بین‌المللی ابن سینا","en":"Ibn Sina International Clinic","ar":"عيادة ابن سينا الدولية","tg":"Клиникаи байналмилалии Ибни Сино"}` | changes/cr-4/request.md item cr-4-8 (the user's map link); content/messages.md (Change request cr-4); content/to-confirm.md item 83 (official names) |
| `dushanbe.address` | `{"fa":"تاجیکستان، دوشنبه، خیابان فاتح نیازی، شمارهٔ ۳۴، کد پستی ۷۳۴۰۰۰","en":"34 Fotekh Niyozi St, Dushanbe 734000, Tajikistan","ar":"طاجيكستان، دوشنبه، شارع فاتح نيازي، رقم 34، الرمز البريدي 734000","tg":"Тоҷикистон, Душанбе, кӯчаи Фотеҳ Ниёзӣ 34, 734000"}` | changes/cr-4/request.md user decision 4; content/messages.md (Change request cr-4) |
| `dushanbe.phone` | `+992446400102` | changes/cr-4/request.md user decision 4; content/to-confirm.md item 83 (whether it books him) |
| `dushanbe.map` | `https://maps.app.goo.gl/Sj4Ug8r8wdjaBijG9` | changes/cr-4/request.md user decision 4 (a plain anchor, architecture 7 cr-4) |
| `areas.list` | `[{"id":"strabismus","drawing":"squint"},{"id":"eyelids","drawing":"eyelid"},{"id":"tear-ducts","drawing":"tear"},{"id":"orbit","drawing":"orbit"},{"id":"cataract-lasik-glaucoma","drawing":"cataract"},{"id":"laser-vision","drawing":"laser"}]` | 01-scope.md change 3; changes/cr-1/request.md item cr-1-12 (R12a); business-plan.md section 9 item 9; changes/cr-6/request.md cr-6-4 |
| `identity.eye_mark` | `true` | R6; business-plan.md section 9 item 14 |
| `identity.sprig` | `true` | R6; business-plan.md section 9 item 14 |
| `identity.strings` | `true` | R6; business-plan.md section 9 item 14 |
| `identity.tab_icon` | `letter` | R6; business-plan.md section 9 item 14 (letter or square) |
| `photos.slots` | `{"slot_3":{"photo":"content/photos/building-front.jpg"},"slot_4":{"photo":"content/photos/doctor-panel.jpg"},"slot_5":"placeholder"}` | R8; changes/cr-2/request.md items cr-2-2 and cr-2-4c (the designer's crops); design-spec.md Photographs, DS-15; business-plan.md section 9 item 16 |
| `photos.dushanbe.file` | `content/photos/dushanbe-visit.webp` | changes/cr-4/request.md user decision 4 (used as is: no crop; metadata and colour profile stripped, pixels in sRGB); R15c |
| `portal.test_notice` | `true` | R90, BA-80: the site is live and the portal holds test data only (changes/cr-8/request.md, answer 1) |
| `portal.test_line` | `{"fa":"این بخش آزمایشی است. اطلاعات پزشکی واقعی وارد نکنید.","en":"This portal is a test. Do not enter real medical details."}` | R90; wording by the tech lead (cr-8-T2) until marketing gives one (content/messages.md, Change request cr-8) |
| `portal.urgent_line` | `{"fa":"پاسخ در روزهای کاری مطب داده می‌شود. اگر بینایی‌تان ناگهان کم شد، چشمتان پس از عمل درد شدید یا قرمزی رو به افزایش دارد، یا آسیب دیده است، منتظر پاسخ نمانید: با مطب به شمارهٔ {phone} تماس بگیرید یا به اورژانس چشم بروید.","en":"Replies come on the office's working days. If your sight suddenly gets worse, your eye has severe pain or growing redness after an operation, or it has been injured, do not wait for a reply: phone the office on {phone} or go to an eye emergency department."}` | R77, DS-83; content/messages.md, Change request cr-8, "Beside every box where a patient writes" ({phone} added by the tech lead); the doctor confirms the signs (content/to-confirm.md item 95) |
| `portal.routing.routine` | `optometrist` | R91; changes/cr-8/request.md answer 4 |
| `portal.insurers.basic` | `[{"key":"social-security","fa":"تأمین اجتماعی","en":"Social Security"},{"key":"iran-health","fa":"بیمهٔ سلامت ایران","en":"Iran Health Insurance"},{"key":"armed-forces","fa":"خدمات درمانی نیروهای مسلح","en":"Armed Forces Medical Services"}]` | R60; changes/cr-8/request.md, "Insurance"; the office adds the rest; business-plan.md section 9 item 27 |
| `portal.insurers.supplementary` | `[]` | R60; empty until the office names them; business-plan.md section 9 item 27 |
| `portal.provinces` | `[{"key":"azarbaijan-sharqi","fa":"آذربایجان شرقی","en":"East Azerbaijan"},{"key":"azarbaijan-gharbi","fa":"آذربایجان غربی","en":"West Azerbaijan"},{"key":"ardabil","fa":"اردبیل","en":"Ardabil"},{"key":"isfahan","fa":"اصفهان","en":"Isfahan"},{"key":"alborz","fa":"البرز","en":"Alborz"},{"key":"ilam","fa":"ایلام","en":"Ilam"},{"key":"bushehr","fa":"بوشهر","en":"Bushehr"},{"key":"tehran","fa":"تهران","en":"Tehran"},{"key":"chaharmahal-bakhtiari","fa":"چهارمحال و بختیاری","en":"Chaharmahal and Bakhtiari"},{"key":"khorasan-jonubi","fa":"خراسان جنوبی","en":"South Khorasan"},{"key":"khorasan-razavi","fa":"خراسان رضوی","en":"Razavi Khorasan"},{"key":"khorasan-shomali","fa":"خراسان شمالی","en":"North Khorasan"},{"key":"khuzestan","fa":"خوزستان","en":"Khuzestan"},{"key":"zanjan","fa":"زنجان","en":"Zanjan"},{"key":"semnan","fa":"سمنان","en":"Semnan"},{"key":"sistan-baluchestan","fa":"سیستان و بلوچستان","en":"Sistan and Baluchestan"},{"key":"fars","fa":"فارس","en":"Fars"},{"key":"qazvin","fa":"قزوین","en":"Qazvin"},{"key":"qom","fa":"قم","en":"Qom"},{"key":"kurdistan","fa":"کردستان","en":"Kurdistan"},{"key":"kerman","fa":"کرمان","en":"Kerman"},{"key":"kermanshah","fa":"کرمانشاه","en":"Kermanshah"},{"key":"kohgiluyeh-boyer-ahmad","fa":"کهگیلویه و بویراحمد","en":"Kohgiluyeh and Boyer-Ahmad"},{"key":"golestan","fa":"گلستان","en":"Golestan"},{"key":"gilan","fa":"گیلان","en":"Gilan"},{"key":"lorestan","fa":"لرستان","en":"Lorestan"},{"key":"mazandaran","fa":"مازندران","en":"Mazandaran"},{"key":"markazi","fa":"مرکزی","en":"Markazi"},{"key":"hormozgan","fa":"هرمزگان","en":"Hormozgan"},{"key":"hamadan","fa":"همدان","en":"Hamadan"},{"key":"yazd","fa":"یزد","en":"Yazd"}]` | R60: the 31 provinces of Iran |
| `portal.hospitals` | `[{"key":"negah","fa":"بیمارستان چشم‌پزشکی نگاه","en":"Negah Eye Hospital"}]` | R93 surgery place; business-plan.md section 9 items 5 and 27 (Negah, class 2; "other" is added by the form) |
| `portal.follow_up_days` | `[1,7,30,90]` | R94; the doctor confirms the check-up days; business-plan.md section 9 item 27 |
| `portal.stage_lines` | `{}` | R95; unset renders nothing until the doctor writes them; business-plan.md section 9 item 27 |
| `portal.note_headings` | `[{"key":"visit","fa":"ویزیت","en":"Visit"},{"key":"allergies","fa":"حساسیت‌ها","en":"Allergies"},{"key":"medicines","fa":"داروها","en":"Medications"},{"key":"history","fa":"سابقهٔ عمومی","en":"General history"},{"key":"eye","fa":"سابقهٔ چشم","en":"Eye history"},{"key":"other-topic","fa":"دیگر","en":"Other"}]` | R73 and design-spec words table "Note headings (R73)", in that order (bug cr-8-sit6-regression-2); "Other" is keyed `other-topic` because `other` is reserved for lists the form completes; `allergies` is required (the allergy mark) |
| `portal.satisfaction_days` | `14` | R96; the mockups win (changes/cr-8/request.md, manager decision 2) |
| `portal.satisfaction` | `true` | R96; the doctor may turn the question off (content/to-confirm.md item 97); business-plan.md section 9 item 27 |
| `portal.signup_daily_ceiling` | `40` | R52 |

## Unset (class 3)

Shown nowhere until the doctor supplies them.

| Key | Value now | Source |
|---|---|---|
| `site.search_verification` | unset | R18a |
| `doctor.council_number` | unset | business-plan.md section 9 item 3 |
| `doctor.publications` | unset | business-plan.md section 9 item 4 |
| `doctor.experience_line` | unset | business-plan.md section 9 item 13 |
| `office.directions` | unset | R14: exit, walking time, parking; business-plan.md section 9 item 7 |
| `office.optometrist.line_named` | unset | R14b; content/to-confirm.md item 82: the same line naming the optometrist, written by marketing once the doctor gives the name |
| `office.visit_fee` | unset | business-plan.md section 9 item 12 |
| `office.insurers` | unset | business-plan.md section 9 item 12 |
| `office.maintainer` | unset | business-plan.md section 9 item 18; R17 |
| `booking.minimum_age` | unset | R13; business-plan.md section 9 item 8 |
| `booking.age_line` | unset | R13: { rule: {fa, en}, younger: {fa, en} } |
| `abroad.reply_language` | unset | R15; business-plan.md section 9 item 11 |
| `abroad.contact_line` | unset | R15 |
| `abroad.airport_line` | unset | R15 |
| `dushanbe.days` | unset | R15b; content/to-confirm.md item 83: his days in Dushanbe |
| `links.whatsapp` | unset | R6; business-plan.md section 9 item 6 |
| `links.hospital` | unset | R6; off until the doctor decides |
| `licence.box` | unset | R7; business-plan.md section 9 item 14; { text: {fa, en}, qr: file, side: file, position: above_footer \| after_first_screen, page_types: [...] } |

## Translations not yet reviewed

Arabic and Tajik text written by the team. Each unit needs the doctor or a native speaker to
read it and a record in `config/translations-reviewed.yaml` with the hash the release check
prints (R48).

| Unit | Reviewer | Date |
|---|---|---|
| `content/ar/areas/cataract-lasik-glaucoma.md` | | |
| `content/ar/areas/eyelids.md` | | |
| `content/ar/areas/laser-vision.md` | | |
| `content/ar/areas/orbit.md` | | |
| `content/ar/areas/strabismus.md` | | |
| `content/ar/areas/tear-ducts.md` | | |
| `content/ar/pages/abroad.md` | | |
| `content/ar/pages/privacy.md` | | |
| `content/tg/areas/cataract-lasik-glaucoma.md` | | |
| `content/tg/areas/eyelids.md` | | |
| `content/tg/areas/laser-vision.md` | | |
| `content/tg/areas/orbit.md` | | |
| `content/tg/areas/strabismus.md` | | |
| `content/tg/areas/tear-ducts.md` | | |
| `content/tg/pages/abroad.md` | | |
| `content/tg/pages/privacy.md` | | |
| `dictionary:ar` | | |
| `dictionary:tg` | | |
| `config:ar` | | |
| `config:tg` | | |

## Every item of business-plan.md section 9

| Item | Where it is held |
|---|---|
| 1 | `doctor.name`, `doctor.other_spellings` |
| 2 | `doctor.role`, `doctor.fellowship_line` |
| 3 | `doctor.council_number` |
| 4 | `doctor.posts`, `doctor.publications` |
| 5 | `doctor.posts`, `portal.hospitals` |
| 6 | `links.whatsapp` |
| 7 | `office.directions`, `hours.days` |
| 8 | `booking.minimum_age` |
| 9 | `areas.list` |
| 10 | `booking.slot_minutes`, `booking.days_ahead`, `booking.hours_before` |
| 11 | `office.languages_line`, `booking.request_promise`, `booking.abroad_answer`, `abroad.form_on`, `abroad.ways`, `abroad.reply_language` |
| 12 | `office.visit_fee`, `office.insurers` |
| 13 | `doctor.experience_line` |
| 14 | `office.map_links_on`, `identity.eye_mark`, `identity.sprig`, `identity.strings`, `identity.tab_icon`, `licence.box` |
| 15 | New patients a week and how they book now: the baseline for O2; not on the site. |
| 16 | `photos.slots` |
| 17 | Who is named as author or reviewer of the medical texts: `author` and `reviewer` in each topic and article file; none is set. |
| 18 | `office.maintainer` |
| 19 | A lawyer or the Council reading the privacy notice and consent wording: `content/*/pages/privacy.md`. |
| 20 | `abroad.removed_countries` |
| 21 | What a patient brings and what happens at a first visit: `content/*/articles/office-visit.md` and `content/*/pages/questions.md`. |
