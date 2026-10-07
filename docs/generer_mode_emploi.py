# Génère docs/Mode_emploi_application_LS.pdf (python docs/generer_mode_emploi.py ; nécessite reportlab).
# À mettre à jour quand les écrans changent (numéro de version cité page 2).
from reportlab.lib.pagesizes import A4
from reportlab.lib.units import mm
from reportlab.lib import colors
from reportlab.lib.styles import ParagraphStyle
from reportlab.lib.enums import TA_CENTER
from reportlab.pdfbase import pdfmetrics
from reportlab.pdfbase.ttfonts import TTFont
from reportlab.platypus import (BaseDocTemplate, PageTemplate, Frame, Paragraph, Spacer, Table, TableStyle,
                                PageBreak, Image, KeepTogether, NextPageTemplate)

pdfmetrics.registerFont(TTFont("Arial", r"C:\Windows\Fonts\arial.ttf"))
pdfmetrics.registerFont(TTFont("Arial-Bold", r"C:\Windows\Fonts\arialbd.ttf"))
pdfmetrics.registerFont(TTFont("Arial-Italic", r"C:\Windows\Fonts\ariali.ttf"))
from reportlab.pdfbase.pdfmetrics import registerFontFamily
registerFontFamily("Arial", normal="Arial", bold="Arial-Bold", italic="Arial-Italic", boldItalic="Arial-Bold")

BLEU = colors.HexColor("#1E4D8B")
BLEU_F = colors.HexColor("#173A6A")
BLEU_C = colors.HexColor("#EBF2FB")
ORANGE = colors.HexColor("#E97A28")
ORANGE_C = colors.HexColor("#FEF4EC")
GRIS = colors.HexColor("#475569")
GRIS_C = colors.HexColor("#F1F5F9")
ROUGE_C = colors.HexColor("#FCEBEB")
ROUGE = colors.HexColor("#A32D2D")

SORTIE = r"C:\Personnel\ls-maintenance-firebase\docs\Mode_emploi_application_LS.pdf"
LOGO = r"C:\Personnel\ls-maintenance-firebase\public\icon-512.png"
URL = "https://ls-maintenance-firebase.vercel.app"

S = {
    "titre": ParagraphStyle("titre", fontName="Arial-Bold", fontSize=30, leading=36, textColor=BLEU_F, alignment=TA_CENTER),
    "soustitre": ParagraphStyle("st", fontName="Arial", fontSize=14, leading=20, textColor=GRIS, alignment=TA_CENTER),
    "h1": ParagraphStyle("h1", fontName="Arial-Bold", fontSize=19, leading=24, textColor=BLEU_F, spaceBefore=4, spaceAfter=8),
    "h2": ParagraphStyle("h2", fontName="Arial-Bold", fontSize=13.5, leading=18, textColor=ORANGE, spaceBefore=10, spaceAfter=4),
    "p": ParagraphStyle("p", fontName="Arial", fontSize=10.5, leading=15, textColor=colors.HexColor("#1F2937"), spaceAfter=5),
    "puce": ParagraphStyle("puce", fontName="Arial", fontSize=10.5, leading=15, leftIndent=14, bulletIndent=3, spaceAfter=2,
                           textColor=colors.HexColor("#1F2937")),
    "num": ParagraphStyle("num", fontName="Arial", fontSize=10.5, leading=15, leftIndent=18, bulletIndent=2, spaceAfter=3,
                          textColor=colors.HexColor("#1F2937")),
    "cell": ParagraphStyle("cell", fontName="Arial", fontSize=9.5, leading=13),
    "cellb": ParagraphStyle("cellb", fontName="Arial-Bold", fontSize=9.5, leading=13, textColor=colors.white),
    "encadre": ParagraphStyle("enc", fontName="Arial", fontSize=10, leading=14.5),
    "toc": ParagraphStyle("toc", fontName="Arial", fontSize=11.5, leading=20, textColor=BLEU_F),
}

def P(t, st="p"): return Paragraph(t, S[st])
def puces(*items): return [Paragraph(i, S["puce"], bulletText="•") for i in items]
def etapes(*items): return [Paragraph(i, S["num"], bulletText=f"{n}.") for n, i in enumerate(items, 1)]

def encadre(titre, texte, fond=BLEU_C, bord=BLEU):
    t = Table([[Paragraph(f"<b>{titre}</b><br/>{texte}", S["encadre"])]], colWidths=[170 * mm])
    t.setStyle(TableStyle([("BACKGROUND", (0, 0), (-1, -1), fond), ("LINEBEFORE", (0, 0), (0, -1), 3, bord),
                           ("LEFTPADDING", (0, 0), (-1, -1), 9), ("RIGHTPADDING", (0, 0), (-1, -1), 9),
                           ("TOPPADDING", (0, 0), (-1, -1), 6), ("BOTTOMPADDING", (0, 0), (-1, -1), 7)]))
    return KeepTogether([Spacer(1, 3), t, Spacer(1, 6)])

def astuce(t): return encadre("Bon à savoir", t)
def attention(t): return encadre("Attention", t, ROUGE_C, ROUGE)

def tableau(lignes, largeurs):
    data = [[Paragraph(c, S["cellb"]) for c in lignes[0]]] + [[Paragraph(c, S["cell"]) for c in l] for l in lignes[1:]]
    t = Table(data, colWidths=[w * mm for w in largeurs], repeatRows=1)
    t.setStyle(TableStyle([
        ("BACKGROUND", (0, 0), (-1, 0), BLEU), ("VALIGN", (0, 0), (-1, -1), "TOP"),
        ("ROWBACKGROUNDS", (0, 1), (-1, -1), [colors.white, GRIS_C]),
        ("GRID", (0, 0), (-1, -1), 0.4, colors.HexColor("#CBD5E1")),
        ("LEFTPADDING", (0, 0), (-1, -1), 5), ("RIGHTPADDING", (0, 0), (-1, -1), 5),
        ("TOPPADDING", (0, 0), (-1, -1), 4), ("BOTTOMPADDING", (0, 0), (-1, -1), 5),
    ]))
    return KeepTogether([t, Spacer(1, 8)])

# ---------- Mise en page ----------
def page_garde(c, doc):
    c.saveState()
    c.setFillColor(BLEU_F); c.rect(0, 0, A4[0], 70 * mm, fill=1, stroke=0)
    c.setFillColor(ORANGE); c.rect(0, 70 * mm, A4[0], 3 * mm, fill=1, stroke=0)
    c.setFillColor(colors.white); c.setFont("Arial-Bold", 13)
    c.drawCentredString(A4[0] / 2, 42 * mm, "LS LOGISTIC & TRANSPORT")
    c.setFont("Arial", 10.5)
    c.drawCentredString(A4[0] / 2, 34 * mm, "Côte d'Ivoire  ·  Édition d'octobre 2026")
    c.restoreState()

def page_normale(c, doc):
    c.saveState()
    c.setFillColor(BLEU_F); c.rect(0, A4[1] - 12 * mm, A4[0], 12 * mm, fill=1, stroke=0)
    c.setFillColor(colors.white); c.setFont("Arial-Bold", 9.5)
    c.drawString(20 * mm, A4[1] - 7.8 * mm, "LS LOGISTIC & TRANSPORT")
    c.setFont("Arial", 9.5)
    c.drawRightString(A4[0] - 20 * mm, A4[1] - 7.8 * mm, "Mode d'emploi de l'application")
    c.setStrokeColor(ORANGE); c.setLineWidth(1.2); c.line(20 * mm, 14 * mm, A4[0] - 20 * mm, 14 * mm)
    c.setFillColor(GRIS); c.setFont("Arial", 8.5)
    c.drawString(20 * mm, 9 * mm, URL)
    c.drawRightString(A4[0] - 20 * mm, 9 * mm, f"Page {doc.page}")
    c.restoreState()

doc = BaseDocTemplate(SORTIE, pagesize=A4, title="Mode d'emploi de l'application LS",
                      author="LS Logistic & Transport", subject="Maintenance et Caisse",
                      leftMargin=20 * mm, rightMargin=20 * mm, topMargin=22 * mm, bottomMargin=20 * mm)
cadre = Frame(doc.leftMargin, doc.bottomMargin, doc.width, doc.height, id="f")
doc.addPageTemplates([PageTemplate(id="garde", frames=[cadre], onPage=page_garde),
                      PageTemplate(id="normal", frames=[cadre], onPage=page_normale)])

h = []
# ---------- Couverture ----------
h += [Spacer(1, 22 * mm), Image(LOGO, width=46 * mm, height=46 * mm), Spacer(1, 12 * mm),
      P("Mode d'emploi", "titre"), Spacer(1, 4 * mm), P("Application LS : Maintenance de la flotte et Caisse", "soustitre"),
      Spacer(1, 3 * mm), P(f"<font color='#E97A28'><b>{URL}</b></font>", "soustitre"),
      NextPageTemplate("normal"), PageBreak()]

# ---------- Sommaire ----------
h += [P("Sommaire", "h1")]
for l in ["1. Installer et ouvrir l'application", "2. Se connecter", "3. Module Maintenance",
          "4. Module Caisse : faire une demande de paiement", "5. Module Caisse : valider, payer, joindre le reçu",
          "6. Pour la Direction", "7. Questions fréquentes", "Annexe : qui peut faire quoi"]:
    h.append(P(l, "toc"))
h += [Spacer(1, 8), astuce("L'application fonctionne sur téléphone, tablette et ordinateur. Les écrans de ce guide "
      "correspondent à la <b>version 33</b> : le numéro de version est affiché sur l'écran de connexion, dans le badge rose sous le logo."),
      PageBreak()]

# ---------- 1 ----------
h += [P("1. Installer et ouvrir l'application", "h1"),
      P(f"L'application s'ouvre dans le navigateur à l'adresse <b>{URL}</b>. Pour la retrouver comme une vraie application, "
        "ajoutez-la à l'écran d'accueil du téléphone :"),
      P("Sur Android (Chrome)", "h2")] + etapes("Ouvrez l'adresse dans Chrome.", "Touchez le menu (les trois points) en haut à droite.",
      "Choisissez <b>Ajouter à l'écran d'accueil</b> (ou <b>Installer l'application</b>).") + [
      P("Sur iPhone (Safari)", "h2")] + etapes("Ouvrez l'adresse dans Safari.", "Touchez le bouton <b>Partager</b> (carré avec une flèche).",
      "Choisissez <b>Sur l'écran d'accueil</b>.") + [
      P("Mises à jour", "h2"),
      P("Quand une nouvelle version est disponible, un bandeau le signale : touchez-le pour recharger. En cas de doute, "
        "fermez puis rouvrez l'application, et vérifiez le numéro de version sur l'écran de connexion."),
      PageBreak()]

# ---------- 2 ----------
h += [P("2. Se connecter", "h1"),
      P("Chaque personne a son propre compte. Sur l'écran de connexion, la liste du personnel est rangée par catégorie "
        "(Administration, Direction de site, Maintenance). Une barre de recherche permet de trouver son nom rapidement."),
      tableau([["Vous êtes", "Ce que vous faites"],
               ["Maintenancier (sans rôle Caisse)", "Touchez votre nom : vous êtes connecté, sans rien taper."],
               ["Personne de la caisse : Caisse, RAF, responsable technique, responsable opérations, superviseur",
                "Touchez votre nom, puis tapez le <b>mot de passe de la caisse</b> communiqué par la Direction."],
               ["Directrice générale", "Touchez votre nom, puis tapez votre <b>mot de passe personnel</b>."]], [60, 110]),
      attention("Ne touchez <b>que votre propre nom</b> : tout ce que vous saisissez est enregistré à votre nom. "
                "Ne donnez jamais le mot de passe de la caisse à quelqu'un d'autre, et ne l'envoyez jamais dans un groupe WhatsApp."),
      P("Le portail", "h2"),
      P("Si vous avez accès aux deux modules, un écran vous propose <b>Maintenance</b> ou <b>Caisse</b>. Sinon, vous arrivez "
        "directement dans votre module."),
      P("Le menu du compte", "h2"),
      P("En haut à droite, le bouton qui porte votre nom ouvre le menu du compte :")] + puces(
      "<b>Changer de module</b> : passer de la Maintenance à la Caisse, et inversement ;",
      "<b>Comptes</b> : gestion du personnel (Direction uniquement) ;",
      "<b>Changer mon mot de passe</b> : pour la Directrice générale ;",
      "<b>Se déconnecter</b> : à faire sur un téléphone partagé.") + [PageBreak()]

# ---------- 3 ----------
h += [P("3. Module Maintenance", "h1"),
      P("La barre du bas donne accès aux six écrans du module :"),
      tableau([["Onglet", "À quoi il sert"],
               ["Accueil", "Bouton <b>Nouvelle entrée</b>, tâches à fermer, dernières saisies."],
               ["Parc", "Compteurs (km, heures, vidanges), Pneus (positions sur chaque engin), Fiches et échéances (visite technique, assurance, carte de transport)."],
               ["Stock", "Articles en stock par magasin, journal des entrées et sorties, réception de pièces."],
               ["Contrôle", "Validations des responsables : sorties de pièces, achats, vérification physique."],
               ["Histo.", "Historique complet des saisies, avec filtres."],
               ["Stats", "Statistiques de l'activité."]], [32, 138]),
      P("Faire une saisie", "h2")] + etapes(
      "Sur l'Accueil, touchez <b>Nouvelle entrée</b>.",
      "Choisissez le type de saisie (voir le tableau ci-dessous).",
      "Choisissez l'engin, le site, puis remplissez les champs demandés (compteur, pièce, montant…).",
      "Ajoutez une photo quand c'est utile : pièce, panne, facture.",
      "Enregistrez.") + [
      tableau([["Type de saisie", "Quand l'utiliser"],
               ["Panne", "Un engin tombe en panne. Crée une tâche ouverte et un ordre de travail."],
               ["Réparation", "Une intervention de réparation. Tâche ouverte et ordre de travail."],
               ["Maintenance journalière", "Contrôle quotidien préventif du camion (liste à cocher)."],
               ["Vidange", "Vidange réalisée (liste à cocher). Crée un ordre de travail."],
               ["Relevé de compteur", "Noter le kilométrage ou les heures d'un engin."],
               ["Visite technique / assurance", "Nouveau justificatif : la date d'échéance est mise à jour."],
               ["En attente de pièces", "Engin immobilisé faute de pièce. Tâche ouverte."],
               ["Pièce changée (sortie)", "Pièce montée sur un engin, prise en stock ou achetée directement. Validée ensuite par un responsable."],
               ["Mise au rebut", "Pièce jetée. Validée ensuite par un responsable."],
               ["Pièce reçue (entrée en stock)", "Pièce livrée au magasin : le stock augmente tout de suite."],
               ["Achat hors stock", "Achat payé directement (fournisseur, mode de paiement, payé par). Justificatif photo obligatoire."]],
              [52, 118]),
      P("Tâches ouvertes et ordres de travail", "h2"),
      P("Une panne, une réparation ou une attente de pièces reste <b>ouverte</b> jusqu'à sa fermeture : sur l'Accueil, "
        "touchez la tâche dans <b>À fermer</b> et indiquez la date de fin. La durée d'immobilisation est calculée automatiquement."),
      P("Les pannes, réparations et vidanges reçoivent un numéro d'ordre de travail <b>OT-AAAA-NNNN</b>. La fiche OT "
        "(intervenants, dépenses, pièces) s'ouvre depuis la saisie et peut être imprimée."),
      astuce("<b>Sans réseau</b>, vous pouvez continuer à saisir : un badge « Hors-ligne » s'affiche, les saisies et les photos "
             "sont gardées sur le téléphone puis envoyées automatiquement au retour du réseau. Ne videz pas les données du navigateur "
             "tant que le compteur d'envois en attente n'est pas revenu à zéro."),
      P("Stock", "h2")] + puces(
      "<b>Articles en stock</b> : quantité par magasin, emplacement, prix. Chaque article affiche sa photo ou, à défaut, une icône "
      "correspondant à la pièce. Un article en rupture apparaît en rouge.",
      "<b>Réceptionner une pièce / matériel</b> : enregistrer une livraison au magasin.",
      "<b>Entrées / sorties</b> : journal de tous les mouvements, exportable.",
      "Les quantités ne se modifient pas à la main : seul un responsable peut faire un ajustement d'inventaire, avec un motif.") + [
      P("Contrôle (responsables)", "h2")] + puces(
      "<b>Sorties</b> : valider ou refuser les pièces sorties et mises au rebut. La validation retire la pièce du stock.",
      "<b>Achats</b> : valider les achats hors stock. Un achat sans photo de facture ou de reçu ne peut pas être validé.",
      "<b>Vérification</b> : cocher les pièces au fur et à mesure du contrôle physique.") + [
      attention("Un responsable ne peut jamais valider sa propre saisie, ni un achat qu'il a lui-même payé."),
      P("Alertes, notifications et rapport", "h2")] + puces(
      "La <b>cloche</b> en haut de l'écran rassemble les alertes : pannes récentes, tâches ouvertes depuis longtemps, validations en attente, "
      "échéances proches, vidanges, pneus usés, ruptures de stock.",
      "Dans les alertes, <b>Recevoir les notifications sur ce téléphone</b> active une notification à chaque nouvelle panne, même application fermée.",
      "Le <b>Rapport mensuel</b> (depuis la synthèse) s'imprime ou s'enregistre en PDF.",
      "Une saisie ne peut plus être supprimée après 24 heures, sauf par un responsable.") + [PageBreak()]

# ---------- 4 ----------
h += [P("4. Module Caisse : faire une demande de paiement", "h1"),
      P("La barre du bas de la Caisse : <b>Demandes</b>, <b>Nouvelle</b> (bouton orange au centre), <b>Pneus</b> (bientôt disponible) "
        "et <b>Paramètres</b>."),
      P("Remplir une nouvelle demande", "h2")] + etapes(
      "<b>Nature de la dépense</b> : touchez le type (Ration, Frais de route, Carburant, Pièces et réparation…). Le service se remplit "
      "tout seul. Indiquez le site, la date, le camion et l'objet.",
      "<b>Détail des montants</b> : une ligne par dépense (libellé et montant). Pour les pièces, décrivez chaque pièce : famille, "
      "pièce exacte, référence, position, qualité, quantité et prix unitaire. Choisissez le mode de paiement : le total à décaisser "
      "s'affiche, frais de transfert compris pour le mobile money.",
      "<b>Qui reçoit, qui paie, qui demande</b> : bénéficiaire (personne qui reçoit l'argent), numéro Wave, exécutant du paiement, "
      "nom du demandeur. Pour une <b>ration</b>, cochez dans la liste les personnes qui en bénéficient : recherche, « Tout cocher », "
      "et ajout d'un nom hors liste (chauffeur, journalier).",
      "<b>Photos justificatives</b> : devis, facture, bon de livraison, ancienne pièce. Elles sont réduites automatiquement.",
      "<b>Circuit et contrôles</b> : l'écran montre qui devra valider, et la liste des contrôles. Puis touchez <b>Envoyer la demande</b>.") + [
      tableau([["Couleur du contrôle", "Signification"],
               ["Vert", "Tout est bon."],
               ["Orange", "Avertissement : vérifiez, mais l'envoi reste possible (doublon possible, date future, pièce d'occasion…)."],
               ["Rouge", "Information manquante : l'envoi est bloqué tant qu'elle n'est pas corrigée."]], [45, 125]),
      astuce("Le formulaire est gardé sur le téléphone en cas de coupure : vous le retrouvez en revenant sur <b>Nouvelle</b>. "
             "L'envoi d'une demande, en revanche, demande une connexion Internet."),
      P("Le circuit de validation", "h2"),
      P("Le circuit dépend du service et du montant total. Valeurs de départ (modifiables par la Direction dans les Paramètres) :"),
      tableau([["Montant total", "Validation"],
               ["Jusqu'à 50 000 F", "Une seule validation : RAF ou DG."],
               ["De 50 001 à 300 000 F", "RAF, puis DG."],
               ["Au-delà de 300 000 F", "RAF, puis DG. Photo du devis ou de la facture obligatoire."]], [50, 120])] + puces(
      "Pour le service <b>Maintenance</b>, le responsable technique donne d'abord son accord.",
      "La Directrice générale peut valider n'importe quelle étape.",
      "Le numéro de la demande est attribué automatiquement : <b>LS-AAMM-NNN</b> (par exemple LS-2610-014).") + [PageBreak()]

# ---------- 5 ----------
h += [P("5. Module Caisse : valider, payer, joindre le reçu", "h1"),
      P("L'écran Demandes", "h2")] + puces(
      "Les flèches en haut changent de <b>mois</b>.",
      "Les trois tuiles <b>En attente</b>, <b>Validées</b>, <b>Refusées</b> donnent le nombre et le montant ; touchez-en une pour filtrer.",
      "Le bloc orange <b>À valider par vous</b> regroupe les demandes qui attendent votre décision.",
      "Les demandes en attente restent visibles quel que soit le mois.",
      "<b>Exporter le mois (CSV)</b> produit un fichier qui s'ouvre dans Excel.") + [
      P("Agir sur une demande", "h2"),
      P("Touchez une demande pour ouvrir son détail. Seuls les boutons auxquels vous avez droit apparaissent :"),
      tableau([["Bouton", "Ce qu'il fait", "Qui"],
               ["Valider", "Valide l'étape en cours (commentaire facultatif).", "Le rôle de l'étape, ou la DG"],
               ["Refuser", "Refuse la demande. Motif obligatoire.", "Le validateur de l'étape, la RAF ou la DG"],
               ["Marquer payé", "Enregistre le paiement : mode, référence, capture de la preuve (facultative).", "Caisse, RAF, DG"],
               ["Joindre le reçu", "Ajoute la photo du reçu ou de la facture (obligatoire).", "Caisse, RAF, DG ou le demandeur"],
               ["Modifier / Corriger et renvoyer", "Corrige la demande ; elle repart au début du circuit.", "Le demandeur ou la DG"],
               ["Annuler la demande", "Annule la demande (motif facultatif).", "Demandeur, RAF ou DG (en attente) ; DG (validée non payée)"]],
              [38, 82, 50]),
      P("Le détail montre aussi le circuit étape par étape (fait, en cours, refusé), le tableau des montants, les photos "
        "(touchez-en une pour l'agrandir) et l'historique de toutes les actions, avec leur auteur et leur date."),
      astuce("Une demande suit toujours le même chemin : <b>création</b>, <b>validations</b>, <b>paiement</b>, puis <b>reçu</b>. "
             "Une demande refusée peut être corrigée puis renvoyée."),
      PageBreak()]

# ---------- 6 ----------
h += [P("6. Pour la Direction", "h1"),
      P("Écran Comptes", "h2"),
      P("Menu du compte, puis <b>Comptes</b> :")] + puces(
      "<b>Mot de passe de la caisse</b> : le définir ou le changer (8 caractères minimum, avec des lettres et des chiffres). "
      "Il s'applique d'un coup à tous les comptes de la caisse ; l'ancien cesse de fonctionner. À communiquer en privé.",
      "<b>Ajouter une personne</b> : nom, poste, catégorie, rôle Maintenance et rôle Caisse.",
      "Pour chaque personne : changer les rôles, ou décocher <b>Actif</b> pour bloquer l'accès (départ de l'entreprise), puis <b>Enregistrer</b>.",
      "Le badge de chaque compte indique sa connexion : sans mot de passe, mot de passe de la caisse, ou mot de passe personnel.") + [
      tableau([["Rôle Maintenance", "Droits"],
               ["Responsable", "Saisies, validations (Contrôle), synthèse, suppression sans délai."],
               ["Saisie", "Saisies de maintenance."],
               ["Consultation", "Lecture seule."]], [45, 125]),
      tableau([["Rôle Caisse", "Rôle dans le circuit"],
               ["DG", "Valide toute étape, paramètres, comptes."],
               ["RAF", "Validation financière, paiement, refus."],
               ["Resp. technique", "Accord préalable des dépenses de maintenance."],
               ["Resp. opérations", "Validation selon les paramètres."],
               ["Caisse", "Paiement et reçus."],
               ["Superviseur", "Fait des demandes."]], [45, 125]),
      P("Paramètres de la Caisse", "h2"),
      P("Onglet <b>Paramètres</b> de la Caisse (modifiable par la DG, consultable par les autres) : frais de transfert mobile money, "
        "paliers de validation et rôles validateurs, services, types de dépense, sites, modes de paiement, modèles de véhicules, "
        "catalogue des pièces. Touchez <b>Enregistrer les paramètres</b> pour appliquer."),
      attention("Un changement de paliers ne modifie pas les demandes déjà envoyées : chaque demande garde le circuit calculé à son envoi."),
      PageBreak()]

# ---------- 7 ----------
h += [P("7. Questions fréquentes", "h1")]
faq = [
    ("Je ne vois pas la Caisse.", "Votre compte n'a pas de rôle Caisse. Demandez-le à la Direction."),
    ("Mon mot de passe est refusé.", "Vérifiez les majuscules (touchez l'œil pour l'afficher). Le mot de passe de la caisse a peut-être "
     "changé : demandez le nouveau à la Direction. Après plusieurs échecs, l'accès est bloqué quelques minutes."),
    ("« Le serveur ne répond pas ».", "Réessayez dans quelques minutes. Si le message revient, prévenez la Direction."),
    ("Je n'ai pas de réseau.", "La Maintenance continue de fonctionner et envoie tout au retour du réseau. Pour la Caisse "
     "(envoi, validation, paiement), il faut Internet ; le formulaire en cours reste gardé sur le téléphone."),
    ("Je me suis trompé de nom.", "Déconnectez-vous tout de suite (menu du compte, Se déconnecter) et prévenez votre responsable."),
    ("J'ai une ancienne version.", "Fermez et rouvrez l'application, ou touchez le bandeau de mise à jour. Vérifiez le numéro sous le logo."),
    ("Une saisie est fausse.", "Pendant 24 heures, vous pouvez la supprimer et la refaire. Ensuite, seul un responsable peut le faire."),
    ("Une demande de caisse est refusée.", "Lisez le motif dans le détail, touchez « Corriger et renvoyer », puis renvoyez."),
]
for q, r in faq:
    h.append(KeepTogether([P(f"<b>{q}</b>", "p"), P(r, "p"), Spacer(1, 2)]))

h += [PageBreak(), P("Annexe : qui peut faire quoi", "h1"),
      tableau([["Action", "Maintenancier", "Superviseur", "Caisse", "RAF", "Resp. tech. / opé.", "DG"],
               ["Saisies de maintenance", "Oui", "Oui", "-", "Selon rôle", "Selon rôle", "Oui"],
               ["Valider sorties et achats", "-", "Selon rôle", "-", "Selon rôle", "Selon rôle", "Oui"],
               ["Faire une demande de paiement", "-", "Oui", "Oui", "Oui", "Oui", "Oui"],
               ["Valider une demande", "-", "-", "-", "Oui", "Son étape", "Oui"],
               ["Payer, joindre le reçu", "-", "Reçu (ses demandes)", "Oui", "Oui", "Reçu (ses demandes)", "Oui"],
               ["Paramètres et comptes", "-", "-", "-", "-", "-", "Oui"]],
              [38, 27, 24, 17, 17, 29, 18]),
      P("<i>« Selon rôle » : dépend du rôle Maintenance attribué à la personne par la Direction.</i>")]

doc.build(h)
print("ok", SORTIE)
