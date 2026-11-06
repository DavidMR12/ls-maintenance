@echo off
rem =============================================================
rem Mise en production de LS Maintenance (une seule commande)
rem   1. Firebase : fonctions + regles Firestore + regles Storage (projet production)
rem   2. Vercel : application en production
rem   3. GitHub : git push
rem S'arrete a la premiere etape en echec. Usage : deploie.cmd        (pause a la fin)
rem                                             deploie.cmd /auto  (sans pause, pour Claude)
rem                                             deploie.cmd /front (Vercel + push seulement)
rem =============================================================
setlocal
cd /d "%~dp0"
chcp 65001 >nul

rem Delai de chargement du code des fonctions (erreur « User code failed to load… Timeout after 10000 »).
rem Guillemets obligatoires : sous cmd, « set VAR=valeur && … » ajoute un espace a la valeur.
set "FUNCTIONS_DISCOVERY_TIMEOUT=60"

set "MODE=%~1"
set "FRONT=0"
if /i "%~1"=="/front" set "FRONT=1"
if /i "%~2"=="/front" set "FRONT=1"
if /i "%~2"=="/auto" set "MODE=/auto"

rem Rien ne part si des modifications ne sont pas enregistrees dans Git (le push n'enverrait pas tout)
git diff --quiet HEAD -- functions src firestore.rules storage.rules firebase.json package.json 2>nul
if errorlevel 1 (
  echo [ARRET] Des fichiers du projet sont modifies mais pas enregistres dans Git ^(commit^).
  git status --short -- functions src firestore.rules storage.rules firebase.json package.json
  goto :echec
)

if "%FRONT%"=="1" goto :vercel

echo.
echo ===== 1/3  Firebase : fonctions + regles (production) =====
call firebase deploy --only functions,firestore:rules,storage --project production
if errorlevel 1 (
  echo.
  echo [!] Echec du deploiement Firebase : nouvel essai dans 20 secondes ^(souvent un delai depasse^)...
  rem Pause de 20 s : timeout echoue quand l'entree est redirigee, lancement automatique ; ping marche partout
  ping -n 21 127.0.0.1 >nul
  call firebase deploy --only functions,firestore:rules,storage --project production
  if errorlevel 1 (
    echo [ARRET] Firebase a echoue deux fois. Si l'erreur parle d'authentification : firebase login --reauth
    goto :echec
  )
)

:vercel
echo.
echo ===== 2/3  Vercel : application en production =====
call vercel --prod --yes
if errorlevel 1 (
  echo.
  echo [!] Echec du deploiement Vercel : nouvel essai dans 20 secondes ^(refus « Not authorized » passager^)...
  rem Pause de 20 s : timeout echoue quand l'entree est redirigee, lancement automatique ; ping marche partout
  ping -n 21 127.0.0.1 >nul
  call vercel --prod --yes
  if errorlevel 1 (
    echo [ARRET] Vercel a echoue deux fois ^(si l'auteur du commit n'est pas reconnu : git config user.email doit etre leonie.makosso@yahoo.fr^).
    goto :echec
  )
)

echo.
echo ===== 3/3  GitHub : git push =====
git push
if errorlevel 1 (
  echo [ARRET] Echec du git push.
  goto :echec
)

echo.
echo ===== Mise en production terminee =====
if /i not "%MODE%"=="/auto" pause
endlocal
exit /b 0

:echec
echo.
echo ===== Mise en production INCOMPLETE : voir le message ci-dessus =====
if /i not "%MODE%"=="/auto" pause
endlocal
exit /b 1
