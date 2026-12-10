# To confirm with the doctor

Generated from `config/site.yaml` by `npm run to-confirm`; do not edit by hand. A test fails when
this file is out of date. `npm run release-check` refuses to pass until every sample value is
replaced and every class 1 and class 2 value is marked `confirmed: true` (R5).

## Sample values

Stand-ins that must be replaced before the site is published.

| Key | Value now | Source |
|---|---|---|
| `site.url` | `https://dr-ferdowsi.example` | stand-in until the user has a domain (R18) |
| `links.linkedin` | `https://www.linkedin.com/in/REPLACE-ME` | changes/cr-1/request.md item cr-1-14: placeholder until the doctor gives the address |

## Not yet confirmed (class 1 and class 2)

Shown on the site now; each needs the doctor to confirm it.

| Key | Value now | Source |
|---|---|---|
| `site.url` | `https://dr-ferdowsi.example` | stand-in until the user has a domain (R18) |
| `doctor.name` | `{"fa":"دکتر احمدعلی فردوسی","en":"Dr Ahmadali Ferdowsi"}` | 00-brief.md; business-plan.md section 9 item 1 |
| `doctor.other_spellings` | `["Ahmad Ali Ferdowsi","Ahmad Ali Ferdosi"]` | research/doctor-profile-second-pass.md; business-plan.md section 9 item 1 |
| `doctor.posts` | `[{"fa":"عضو هیئت علمی دانشگاه علوم پزشکی شهید بهشتی","en":"Faculty member, Shahid Beheshti University of Medical Sciences"},{"fa":"جراح بیمارستان چشم‌پزشکی نگاه","en":"Surgeon at Negah Eye Hospital"}]` | marketing-plan.md section 3 message 2; business-plan.md section 9 items 4 and 5 |
| `doctor.training` | `[{"fa":"متولد ۱۳۳۸ در بادرود، استان اصفهان","en":"Born in 1959 in Badrud, Isfahan Province"},{"fa":"دبیرستان در کاشان","en":"School in Kashan"},{"fa":"دکترای پزشکی، دانشگاه علوم پزشکی اصفهان","en":"Medical degree, Isfahan University of Medical Sciences"},{"fa":"فلوشیپ اربیت و پلاستیک، دانشگاه علوم پزشکی شهید بهشتی","en":"Orbit & Plastic Fellowship, Shahid Beheshti University of Medical Sciences"}]` | 01-scope.md change 5; changes/cr-1/request.md item cr-1-3 (fellowship entry) |
| `doctor.personal_note` | `{"fa":"به موسیقی سنتی ایرانی، طبیعت، باغبانی و مستندهای تاریخی ایران علاقه دارد و بیشتر وقت آزادش را با خانواده‌اش می‌گذراند.","en":"He enjoys traditional Iranian music, nature, gardening and historical documentaries about Iran, and spends most of his free time with his family."}` | 01-scope.md change 4 |
| `doctor.approach_line` | `{"fa":"جراحی‌های دکتر فردوسی هم به کارِ چشم و پلک توجه دارد و هم به ظاهرِ آن.","en":"His operations care for both how the eyes and eyelids work and how they appear."}` | changes/cr-1/request.md item cr-1-2; content/messages.md (Change request cr-1) |
| `office.office_line` | `{"fa":"تهران، خیابان شریعتی، بین ظفر و میرداماد","en":"Shariati St, Tehran, Iran"}` | marketing-plan.md section 3 message 3 |
| `office.coordinates` | `{"lat":35.76342180918459,"lng":51.444962346314256}` | 01-scope.md change 3 |
| `office.map_links` | `{"google":"https://maps.app.goo.gl/ctnFoHr6AJNbm7JB8","neshan":"https://neshan.org/maps/@{lat},{lng},17.0z","balad":"https://balad.ir/location?latitude={lat}&longitude={lng}&zoom=17"}` | 01-scope.md change 3 (google); research/clinic-location-and-map-links.md (neshan, balad: undocumented formats) |
| `office.map_links_on` | `true` | R6; business-plan.md section 9 item 14 |
| `office.location_line` | `{"fa":"مطب در خیابان زیبا (کودکان میناب) است، در ضلع شرقی خیابان شریعتی، بین ظفر و میرداماد.","en":"The office is in Ziba St (Koodakan-e Minab), on the east side of Shariati St, between Zafar and Mirdamad."}` | changes/cr-1/request.md item cr-1-5; content/messages.md (Change request cr-1); R14 |
| `office.services` | `[{"id":"glasses","name":{"fa":"تجویز عینک","en":"Prescriptions for glasses"}},{"id":"contact-lenses","name":{"fa":"تجویز لنز تماسی","en":"Prescriptions for contact lenses"}},{"id":"botox","name":{"fa":"تزریق بوتاکس","en":"Botox (botulinum toxin) injection"}}]` | changes/cr-1/request.md item cr-1-13; R14a; content/messages.md (Change request cr-1) |
| `office.own_site_line` | `{"fa":"این سایتِ مطب دکتر احمدعلی فردوسی است. نشانی، تلفن و ساعت‌ها را خودِ مطب نوشته است.","en":"This is the doctor's own site. The address, phone number and hours come from his office."}` | marketing-plan.md section 3 message 10; R4 |
| `hours.days` | `["sat","mon","wed"]` | 00-brief.md; business-plan.md section 9 item 7 |
| `booking.slot_minutes` | `15` | business-plan.md section 4 C; business-plan.md section 9 item 10 |
| `booking.days_ahead` | `45` | business-plan.md section 4 C; business-plan.md section 9 item 10 |
| `booking.hours_before` | `2` | business-plan.md section 4 C; business-plan.md section 9 item 10 |
| `booking.per_number` | `2` | R26 |
| `booking.daily_booking_ceiling` | `24` | R26a |
| `booking.daily_request_ceiling` | `40` | manager decision for the build, 2026-12-08 (architecture section 7) |
| `booking.per_client_hour` | `30` | R26; openapi.yaml rule 14 |
| `booking.retention_months` | `6` | R37; a request never closed is deleted this many months after arrival (manager decision, 2026-12-08) |
| `booking.request_promise` | `{"fa":"مطب در یکی از دو روز کاری بعدی با شما تماس می‌گیرد.","en":"The office will phone you on one of its next two working days."}` | R23; business-plan.md section 9 item 11 |
| `booking.abroad_answer` | `{"fa":"مطب در روزهای کاری خود پاسخ می‌دهد.","en":"The office answers on its working days."}` | R15; business-plan.md section 9 item 11 |
| `booking.abroad_ticket_line` | `{"fa":"برای دیدن این‌که این نوبت هنوز برقرار است، «پیگیری نوبت» را نگاه کنید.","en":"To see whether this time still stands, look at 'Check a booking'."}` | R22; changes/cr-1/request.md item cr-1-11; content/messages.md (Change request cr-1) |
| `booking.abroad_pointer` | `{"fa":"خارج از ایران زندگی می‌کنید؟ مشخصات خود را در صفحهٔ بیماران خارج از ایران بفرستید.","en":"Living outside Iran? Send your details on the page for patients abroad."}` | R23; marketing-plan.md section 3, two lines for people abroad |
| `booking.paused_line` | `{"fa":"نوبت‌گیری اینترنتی برای امروز متوقف شده است. شماره‌تان را بگذارید یا با مطب تماس بگیرید.","en":"Online booking is paused for today. Leave your number or phone the office."}` | R26a; wording to be replaced by content/messages.md (marketing) |
| `abroad.form_on` | `true` | R15a; business-plan.md section 9 item 11 |
| `abroad.ways` | `["call"]` | R15; business-plan.md section 9 item 11 |
| `abroad.removed_countries` | `[]` | R15; business-plan.md section 9 item 20 |
| `areas.list` | `[{"id":"strabismus","drawing":"squint"},{"id":"eyelids","drawing":"eyelid"},{"id":"tear-ducts","drawing":"tear"},{"id":"orbit","drawing":"orbit"},{"id":"cataract-lasik-glaucoma","drawing":"cataract"}]` | 01-scope.md change 3; changes/cr-1/request.md item cr-1-12 (R12a); business-plan.md section 9 item 9 |
| `identity.eye_mark` | `true` | R6; business-plan.md section 9 item 14 |
| `identity.sprig` | `true` | R6; business-plan.md section 9 item 14 |
| `identity.strings` | `true` | R6; business-plan.md section 9 item 14 |
| `identity.tab_icon` | `letter` | R6; business-plan.md section 9 item 14 (letter or square) |
| `photos.slots` | `{"slot_3":"placeholder","slot_4":"placeholder","slot_5":"placeholder"}` | R8; design-spec.md Photographs; business-plan.md section 9 item 16 |

## Unset (class 3)

Shown nowhere until the doctor supplies them.

| Key | Value now | Source |
|---|---|---|
| `site.search_verification` | unset | R18a |
| `doctor.council_number` | unset | business-plan.md section 9 item 3 |
| `doctor.publications` | unset | business-plan.md section 9 item 4 |
| `doctor.experience_line` | unset | business-plan.md section 9 item 13 |
| `office.directions` | unset | R14: exit, walking time, parking; business-plan.md section 9 item 7 |
| `office.visit_fee` | unset | business-plan.md section 9 item 12 |
| `office.insurers` | unset | business-plan.md section 9 item 12 |
| `office.maintainer` | unset | business-plan.md section 9 item 18; R17 |
| `booking.minimum_age` | unset | R13; business-plan.md section 9 item 8 |
| `booking.age_line` | unset | R13: { rule: {fa, en}, younger: {fa, en} } |
| `abroad.reply_language` | unset | R15; business-plan.md section 9 item 11 |
| `abroad.contact_line` | unset | R15 |
| `abroad.airport_line` | unset | R15 |
| `links.whatsapp` | unset | R6; business-plan.md section 9 item 6 |
| `links.hospital` | unset | R6; off until the doctor decides |
| `licence.box` | unset | R7; business-plan.md section 9 item 14; { text: {fa, en}, qr: file, side: file, position: above_footer \| after_first_screen, page_types: [...] } |

## Every item of business-plan.md section 9

| Item | Where it is held |
|---|---|
| 1 | `doctor.name`, `doctor.other_spellings` |
| 2 | `doctor.role`, `doctor.fellowship_line` |
| 3 | `doctor.council_number` |
| 4 | `doctor.posts`, `doctor.publications` |
| 5 | `doctor.posts` |
| 6 | `links.whatsapp` |
| 7 | `office.directions`, `hours.days` |
| 8 | `booking.minimum_age` |
| 9 | `areas.list` |
| 10 | `booking.slot_minutes`, `booking.days_ahead`, `booking.hours_before` |
| 11 | `booking.request_promise`, `booking.abroad_answer`, `abroad.form_on`, `abroad.ways`, `abroad.reply_language` |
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
