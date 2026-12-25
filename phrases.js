'use strict';
// "I love you" in 60 languages. One per line, `Language: phrase`.
const PHRASES = `English: I love you
Hindi: मैं तुमसे प्यार करता हूँ
Bengali: আমি তোমাকে ভালোবাসি
Tamil: நான் உன்னை காதலிக்கிறேன்
Telugu: నేను నిన్ను ప్రేమిస్తున్నాను
Marathi: माझं तुझ्यावर प्रेम आहे
Gujarati: હું તને પ્રેમ કરું છું
Kannada: ನಾನು ನಿನ್ನನ್ನು ಪ್ರೀತಿಸುತ್ತೇನೆ
Malayalam: ഞാൻ നിന്നെ സ്നേഹിക്കുന്നു
Punjabi: ਮੈਂ ਤੈਨੂੰ ਪਿਆਰ ਕਰਦਾ ਹਾਂ
Odia: ମୁଁ ତୁମକୁ ଭଲପାଏ
Assamese: মই তোমাক ভাল পাওঁ
Urdu: مجھے تم سے محبت ہے
Nepali: म तिमीलाई माया गर्छु
Sinhala: මම ඔයාට ආදරෙයි
Spanish: Te amo
French: Je t’aime
Italian: Ti amo
Portuguese: Amo-te
Catalan: T’estimo
Romanian: Te iubesc
Latin: Te amo
German: Ich liebe dich
Dutch: Ik hou van jou
Afrikaans: Ek is lief vir jou
Swedish: Jag älskar dig
Danish: Jeg elsker dig
Norwegian: Jeg elsker deg
Icelandic: Ég elska þig
Finnish: Minä rakastan sinua
Estonian: Ma armastan sind
Latvian: Es tevi mīlu
Lithuanian: Aš tave myliu
Polish: Kocham cię
Czech: Miluji tě
Slovak: Ľúbim ťa
Slovenian: Ljubim te
Croatian: Volim te
Serbian: Волим те
Bulgarian: Обичам те
Russian: Я тебя люблю
Ukrainian: Я тебе кохаю
Hungarian: Szeretlek
Greek: Σ’ αγαπώ
Albanian: Të dua
Turkish: Seni seviyorum
Irish: Tá mé i ngrá leat
Welsh: Rwy’n dy garu di
Basque: Maite zaitut
Arabic: أحبك
Persian: دوستت دارم
Hebrew: אני אוהב אותך
Armenian: Ես քեզ սիրում եմ
Georgian: მე შენ მიყვარხარ
Mandarin: 我爱你
Japanese: 愛してる
Korean: 사랑해
Vietnamese: Anh yêu em
Indonesian: Aku cinta kamu
Swahili: Nakupenda`.split('\n').map(l => l.split(': '));
