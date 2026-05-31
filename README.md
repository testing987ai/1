# Éditeur Excel — Render + Supabase

## Structure du projet

```
render-app/
├── server.js          ← Backend Express (remplace les Netlify Functions)
├── package.json
├── render.yaml        ← Config Render (remplace netlify.toml)
├── .gitignore
└── public/
    └── index.html     ← Frontend (inchangé)
```

## Ce qui a changé par rapport à la version Netlify

| Netlify | Render |
|---------|--------|
| `netlify/functions/data.js` | `server.js` route `GET/POST /api/data` |
| `netlify/functions/admin-login.js` | `server.js` route `POST /api/admin/login` |
| `netlify/functions/admin-data.js` | `server.js` route `GET /api/admin/data` |
| `netlify/functions/admin-reset.js` | `server.js` route `POST /api/admin/reset` |
| `netlify/functions/admin-export.js` | `server.js` route `GET /api/admin/export` |
| `netlify.toml` | `render.yaml` |

**Supabase est identique** — mêmes tables, mêmes requêtes, mêmes variables d'environnement.

---

## Déploiement sur Render (étape par étape)

### 1. Préparer le repo GitHub

```bash
git init
git add .
git commit -m "initial commit"
git remote add origin https://github.com/VOTRE_USER/excel-editor.git
git push -u origin main
```

### 2. Créer le service sur Render

1. Connectez-vous sur [render.com](https://render.com)
2. Cliquez **New → Web Service**
3. Connectez votre repo GitHub
4. Render détecte automatiquement Node.js
5. Vérifiez les paramètres :
   - **Build Command** : `npm install`
   - **Start Command** : `node server.js`
   - **Plan** : Free

### 3. Variables d'environnement

Dans Render → votre service → **Environment**, ajoutez :

| Clé | Valeur |
|-----|--------|
| `SUPABASE_URL` | URL de votre projet Supabase |
| `SUPABASE_SERVICE_ROLE_KEY` | Clé service Supabase (Settings → API) |
| `ADMIN_PASSWORD` | Votre mot de passe admin |
| `JWT_SECRET` | Une chaîne aléatoire longue |

### 4. Déployer

Cliquez **Deploy** — Render installe les dépendances et lance le serveur.
Votre URL sera `https://excel-editor.onrender.com`.

---

## Tables Supabase requises (inchangées)

```sql
-- Table principale (une seule ligne, id=1)
CREATE TABLE app_data (
  id            INTEGER PRIMARY KEY,
  columns       JSONB NOT NULL,
  rows          JSONB NOT NULL,
  last_modified TIMESTAMPTZ DEFAULT NOW()
);
INSERT INTO app_data (id, columns, rows)
VALUES (1, '["Nom","Donnée","Remarque"]', '[["","",""],["","",""],["","",""],["","",""],["","",""]]');

-- Historique des sauvegardes
CREATE TABLE save_history (
  id         SERIAL PRIMARY KEY,
  saved_at   TIMESTAMPTZ DEFAULT NOW(),
  ip         TEXT,
  user_agent TEXT,
  rows       INTEGER,
  cols       INTEGER,
  action     TEXT DEFAULT 'save'
);
```

---

## Note sur le free tier Render

Le service s'endort après **15 minutes d'inactivité** (premier chargement ~30 secondes).
Pour éviter ça, utilisez un service de ping comme [cron-job.org](https://cron-job.org) 
qui appelle `https://votre-app.onrender.com/api/data` toutes les 10 minutes gratuitement.
