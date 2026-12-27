# Nabster Delivery

## تطبيق وبوت تلغرام لإدارة طرود Yalidine

مشروع مجاني ومفتوح المصدر، موجّه للبائعين في الجزائر الذين يستقبلون طلباتهم عبر فيسبوك وتلغرام. بدل إدخال كل طلب يدويًا، أرسل معلومات الزبون في رسالة واحدة، راجع الملخص، ثم أكّد لإنشاء الطرد.

### ✨ المميزات
- إنشاء الطرود من تلغرام أو من تطبيق الحاسوب
- فهم رسائل الزبائن بالدارجة والعربية والفرنسية بمساعدة Gemini (اختياري)
- التعرف على الولاية والبلدية وعرض سعر التوصيل
- التوصيل إلى المنزل أو إلى مكتب Yalidine
- رقم التتبع والملصق بعد إنشاء الطرد
- تنبيه على تلغرام عند تغيّر حالة الطرد
- متابعة الطرود الجارية والمسلّمة والمرتجعة
- واجهة عصرية بوضع فاتح ووضع داكن

### 🔒 الأمان والخصوصية
- لا يُنشأ أي طرد دون تأكيدك
- البوت لا ينفّذ إلا طلبات صاحبه
- المفاتيح محفوظة على حاسوبك ولا تظهر في الواجهة
- عند استعمال Gemini، يُخفى رقم الهاتف قبل الإرسال، أما الاسم والعنوان فيُرسلان

### ⚙️ المتطلبات
- حاسوب Windows مع Python
- حساب Yalidine مع مفاتيح API
- بوت تلغرام مجاني من BotFather
- مفتاح Gemini (اختياري)

---


Bot Telegram privé et application Windows pour créer et suivre des colis [Yalidine](https://yalidine.app) (Algérie) à partir d'un simple message.

بوت تلغرام خاص لإنشاء طرود Yalidine وتتبعها برسالة واحدة.

> Projet indépendant, non affilié à Yalidine, à Telegram ni à Google.

![Écran Mes colis de l'application, avec des colis fictifs](capture.png)

## Fonctions

- Crée un colis à partir d'un message, après un résumé et une confirmation
- Reconnaît les wilayas en arabe, en français ou par numéro
- Propose les communes les plus proches sous forme de boutons, même écrites en arabe
- Affiche le tarif de livraison, à domicile ou au bureau (stop desk)
- Envoie le numéro de suivi et l'étiquette, puis une alerte à chaque changement de statut
- Ne traite que les commandes de son propriétaire
- Application PC en français : liste des colis, formulaire de commande, réglages, mode sombre
- Facultatif : lit les messages écrits librement (darija, arabe, français) avec Gemini

Les messages du bot sont en arabe.

## Installation

Il faut Python 3.9 ou plus récent, un bot créé avec [@BotFather](https://t.me/BotFather), et l'API ID et l'API Token Yalidine (page « Développement » du compte).

### Application Windows

1. Téléchargez le projet (**Code > Download ZIP**) et extrayez-le.
2. Double-cliquez sur `INSTALLER.bat`. Il crée `Nabster Delivery.exe` et un raccourci sur le Bureau.
3. Ouvrez l'application, remplissez **Réglages**, puis **Vérifier et enregistrer**.

L'interface s'ouvre dans une fenêtre Microsoft Edge ou Google Chrome. Le bot Telegram tourne tant que cette fenêtre est ouverte ou réduite.

### Bot seul, sans fenêtre (Windows, Linux, macOS)

```
pip install -r requirements.txt
python installer.py
```

`installer.py` demande les clés, les teste, crée le fichier `.env` et démarre le bot. Pour le relancer ensuite : `python bot.py`. Sous Windows, remplacez `python` par `py` si besoin.

## Envoyer une commande

Une information par ligne :

```
أحمد بن علي
0550123456
وهران
السانية
حذاء 42
4500
```

- Adresse : ajoutez une ligne après la commune
- Livraison au bureau : ajoutez `bureau` ou `مكتب` en dernière ligne

Avec une clé Gemini, un message libre marche aussi :

```
salam ana karim nheb sabat 42 l wahran es senia, 0550123456, 4500
```

| Commande | Effet |
| --- | --- |
| `/list` | Derniers colis |
| `/track yal-XXXXXX` | Statut d'un colis |
| `/help` | Mode d'emploi |

## Réglages

Les réglages sont dans `.env` (modèle : `.env.example`) : wilaya d'expédition, poids et dimensions par défaut, fréquence de vérification des statuts.

## Gemini et données personnelles

Sans clé Gemini, rien n'est envoyé à Google. Avec une clé, les messages qui ne suivent pas le format ci-dessus sont transmis à l'API Gemini. Le numéro de téléphone est masqué avant l'envoi, mais le nom et l'adresse sont transmis. Sur l'offre gratuite, Google peut utiliser ces contenus pour améliorer ses produits.

La clé se crée sur [Google AI Studio](https://aistudio.google.com).

## Organisation du code

| Fichier | Rôle |
| --- | --- |
| `bot.py` | Bot Telegram, appels à Yalidine et à Gemini |
| `app.py` | Application PC : serveur limité à `127.0.0.1` et ouverture de la fenêtre |
| `ui/` | Code source de l'interface (React, TypeScript) |
| `ui.html` | Interface construite, utilisée par `app.py` |
| `installer.py` | Configuration du bot seul, en ligne de commande |

Pour modifier l'interface, avec Node.js 20.19 ou plus récent :

```
cd ui
npm install
npm run build
```

Copiez ensuite `ui/dist/index.html` à la place de `ui.html`.

## Sécurité

- L'interface ne reçoit jamais la valeur des clés, seulement si elles sont enregistrées.

- Ne publiez jamais `.env` (clés) ni `bot.db` (noms des clients). Le `.gitignore` les exclut.
- Si une clé a fuité, remplacez-la : `/revoke` dans BotFather, « Régénérer » chez Yalidine, suppression de la clé dans Google AI Studio.
- Un seul programme à la fois peut utiliser un même bot.

## Limites

- Confirmer une commande crée un vrai colis. Commencez par un colis test et supprimez-le tant qu'il est « En préparation ».
- L'IA peut se tromper : relisez toujours le résumé.
- Retirer un colis de la liste ne le supprime pas chez Yalidine.
- Le poids et les dimensions sont les mêmes pour tous les colis.

## Licence

[MIT](LICENSE)
