// Détail d'une demande : statut, actions permises, circuit, lignes, informations, photos, historique.
import Select from "../Select";
import Tableau from "../Tableau";
import React, { useEffect, useState } from "react";
import { ChevronLeft, Check, X, Banknote, Receipt, Pencil, Trash2, Clock, Loader2, FileText, HelpCircle, MessageSquare, Wallet, MapPin, CalendarDays, Truck, AlertTriangle, Repeat, ExternalLink, Inbox, Paperclip,
  User, UserCheck, Smartphone, Layers, Store, Flag, ShieldAlert, ListChecks, ClipboardList, Camera, History, Users,
  Image as ImageIcone, Utensils, Wrench, XCircle, Ban, Undo2, Send } from "lucide-react";
import { TEINTES_ETAPES } from "../EtapesSaisie";
import { EnTeteFiche, EtapeFrise, Frise, GrilleInfos, HistoriqueFiche, ListePastilles, pastillePersonne, enPhrase } from "../vuesFiche";
import {
  formatF, formatDate, typeDe, etapeCourante, justificatifsManquants, aRecuPaiement, aJustificatif,
  peutValider, peutValiderPdrEnCaisse, accordFinalPdrReserve, peutRefuser, peutRefuserPaiement, paiementRefuse, peutDemanderInfos, peutRepondreInfos, infosEnAttente, peutPayer, sansRecuEnAttente, peutJoindreRecuPaiement, peutJoindreJustificatif, peutModifier, peutAnnuler,
  fournisseurManquant, exigePhotoArticles, listeCamions,
  estDemandeMaintenance, estRepriseMaintenance, alerteAchatMaintenance, TEXTE_ALERTE_MAINTENANCE, COULEUR_ALERTE_MAINTENANCE,
  annulationParDemandeur, codeCaisseValide, texteRepetition, compteDuMode, soldeWaveInsuffisant, enginDeLigne, doublonsRations,
  acomptesDe, montantPaye, resteAPayer, recusDe, montantSaisi, controlerAcompte, chauffeursDemande, libelleConcernes, nomAvecFonction,
  modesPermis, modeImpose,
} from "../../functions/shared/caisse/index.js";
import { ChampCode } from "./CodeCaisse";
import { messageErreur } from "../session";
import { suivreDemande, compresserImage, envoyerPhotoCaisse, envoyerProforma, commandeCaisse } from "./caisse-service";
import { iconeArticle } from "../IconeArticle";
import { getEngin } from "../data/parc";
import { IconeType, EtiquetteEtat, couleurEtat, Carte, Champ, Fenetre, Visionneuse, classeChamp, nomsDesRoles, formatDateHeure, BoutonPdf } from "./ui";
import { exporterFicheDemande } from "./pdf";
import EncadreRefus from "../EncadreRefus";
import { EncadreAValider, BoutonDecision } from "../EncadreValidation";
import { NATURES_JUSTIFICATIF, MESSAGE_NATURE_JUSTIFICATIF, libelleNatureJustificatif } from "../../functions/shared/caisse/transitions.js";
import { BoutonRetour } from "../habillage";
import { demanderTexte } from "../Dialogues";

export default function DetailDemande({ id, config, utilisateur, utilisateurs, personnes = [], toutes, onToast, online, onRetour, onModifier, soldeWave, libelleRetour = "Demandes" }) {
  const chargee = toutes.find((d) => d.id === id);
  const [seule, setSeule] = useState(undefined);
  const [action, setAction] = useState(null);
  const [zoom, setZoom] = useState(null);
  // Demande hors des listes chargées (autre mois) : lecture directe
  useEffect(() => (chargee ? undefined : suivreDemande(id, setSeule)), [id, !!chargee]);
  const d = chargee || seule;

  const retour = <BoutonRetour onClick={onRetour}>{libelleRetour}</BoutonRetour>;
  if (d === undefined) return <div className="space-y-4">{retour}<div className="text-center py-10"><Loader2 className="w-6 h-6 animate-spin mx-auto text-slate-400" /></div></div>;
  if (!d) return <div className="space-y-4">{retour}<p className="text-center text-slate-500 py-10">Demande introuvable.</p></div>;

  const t = typeDe(d.type, config);
  const e = etapeCourante(d);
  const couleur = couleurEtat(d);
  const avecEngins = (d.lignes || []).some((l) => enginDeLigne(l));
  // Rations : même chauffeur le même jour, ou même camion avec un autre chauffeur (alerte pour le valideur)
  const doublons = doublonsRations(d, toutes.filter((x) => x.id !== d.id));
  const manque = justificatifsManquants(d);
  const signe = (x) => (x ? `Joint par ${x.by?.nom || "—"} · ${formatDateHeure(x.at)}${x.note ? ` · ${x.note}` : ""}` : "");
  const boutons = [
    peutValider(d, utilisateur, config) && !fournisseurManquant(d) && { k: "valider", label: `Valider${e ? ` — ${e.label}` : ""}`, icone: Check, cls: "bg-gradient-to-r from-emerald-600 to-emerald-500 text-white shadow-md" },
    // Demande d'achat de la Maintenance : la RAF et la Direction valident aussi ici (décision transmise à la Maintenance)
    peutValiderPdrEnCaisse(d, utilisateur) && { k: "validerPdr", label: `Valider${e ? ` — ${e.label}` : ""}`, icone: Check, cls: "bg-gradient-to-r from-emerald-600 to-emerald-500 text-white shadow-md" },
    peutRefuser(d, utilisateur, config) && { k: "refuser", label: "Refuser", icone: X, cls: "bg-gradient-to-r from-red-600 to-red-500 text-white shadow-md" },
    // Troisième choix (demande de la Direction du 18/10/2026) : la demande reste en suspens jusqu'à la réponse du demandeur
    peutDemanderInfos(d, utilisateur, config) && { k: "infos", label: "Demander des informations", icone: HelpCircle, cls: "bg-gradient-to-r from-purple-700 to-purple-500 text-white shadow-md" },
    peutRepondreInfos(d, utilisateur) && { k: "repondre", label: "Fournir les informations demandées", icone: MessageSquare, cls: "bg-gradient-to-r from-purple-700 to-purple-500 text-white shadow-md" },
    peutPayer(d, utilisateur) && { k: "payer", label: acomptesDe(d).length ? `Payer le reste (${formatF(resteAPayer(d))})` : "Marquer payé", icone: Banknote, cls: "bg-gradient-to-r from-ls-blue-700 to-ls-blue-500 text-white shadow-md" },
    // Paiement partiel (SAF, 23/10/2026) : un ou plusieurs acomptes jusqu'au solde
    peutPayer(d, utilisateur) && { k: "acompte", label: "Enregistrer un acompte", icone: Banknote, cls: "bg-gradient-to-r from-purple-600 to-fuchsia-500 text-white shadow-md" },
    // Formation du 19/10/2026 (point 19) : juste à côté de « Marquer payé » ; la demande revient au demandeur
    peutRefuserPaiement(d, utilisateur) && { k: "refusPaiement", label: "Refuser le paiement", icone: X, cls: "bg-gradient-to-r from-red-600 to-red-500 text-white shadow-md" },
    peutJoindreRecuPaiement(d, utilisateur) && { k: "recuPaiement", label: aRecuPaiement(d) ? "Joindre un autre reçu de paiement" : "Joindre le reçu de paiement", icone: Receipt, cls: "bg-gradient-to-r from-ls-blue-700 to-ls-blue-500 text-white shadow-md" },
    peutJoindreJustificatif(d, utilisateur) && { k: "justificatif", label: "Joindre la pièce justificative", icone: Receipt, cls: "bg-gradient-to-r from-ls-blue-700 to-ls-blue-500 text-white shadow-md" },
    peutModifier(d, utilisateur) && { k: "modifier", label: d.statut === "refuse" ? "Corriger et renvoyer" : infosEnAttente(d) ? "Modifier la demande" : "Modifier", icone: Pencil, cls: "bg-white border border-slate-200 text-slate-700 shadow-sm" },
    peutAnnuler(d, utilisateur) && { k: "annuler", label: "Annuler la demande", icone: Trash2, cls: "bg-white border border-slate-200 text-slate-700 shadow-sm" },
  ].filter(Boolean);

  const toutesPhotos = [
    ...(d.photos || []),
    ...(d.paiement?.photo ? [{ ...d.paiement.photo, label: "Reçu de paiement" }] : []),
    ...(d.recuPaiement?.photo ? [{ ...d.recuPaiement.photo, label: "Reçu de paiement" }] : []),
    ...(d.justificatif?.photo ? [{ ...d.justificatif.photo, label: libelleNatureJustificatif(d.justificatif) || "Pièce justificative" }] : []),
    ...(d.justificatif?.photoArticles ? [{ ...d.justificatif.photoArticles, label: "Articles achetés" }] : []),
    ...(d.recu?.photo ? [{ ...d.recu.photo, label: "Reçu" }] : []),
    ...(d.recu?.photoArticles ? [{ ...d.recu.photoArticles, label: "Articles achetés" }] : []),
  ];
  const chauffeurs = chauffeursDemande(d);
  // Une pastille par camion et par personne au lieu d'une longue phrase (demande de David du 13/11/2026)
  const posteDe = (n) => (personnes || []).find((p) => String(p?.nom || "").trim().toUpperCase() === String(n || "").trim().toUpperCase())?.poste;
  const pastillesCamions = listeCamions(d).map((c) => (getEngin(c) ? { titre: c, sous: getEngin(c).marque, Icone: Truck } : { titre: /^[A-Z\s]+$/.test(c) && !/\d/.test(c) ? enPhrase(c) : c, Icone: Truck }));
  const dejaListes = new Set(chauffeurs.map((n) => String(n).trim().toUpperCase()));
  const autresBeneficiaires = (d.beneficiaires || []).filter((n) => !dejaListes.has(String(n).trim().toUpperCase()));
  const pastillesChauffeurs = chauffeurs.map((n) => pastillePersonne(n, posteDe(n), /^hse\b/i.test(String(d.service || "").trim()) ? User : UserCheck));
  // Habillage de la fiche (v293, demande de David du 10/11/2026) : icône de la nature et avancement (circuit, paiement, reçu, justificatif)
  const IconeNature = iconeNature(t.icon);
  const etapesTotal = (d.circuit || []).length + 3;
  const etapesFaites = (d.circuit || []).filter((s) => s.fait).length + (d.paiement ? 1 : 0) + (aRecuPaiement(d) ? 1 : 0) + (aJustificatif(d) ? 1 : 0);
  // Icône de couleur devant chaque information (v284, demande de David du 10/11/2026)
  const I = (Icone, teinte) => ({ Icone, classe: TEINTES_ETAPES[teinte] });
  const info = [
    ["Bénéficiaire global", d.benef, I(User, "sarcelle")], ["Numéro Wave", d.wave || ((d.lignes || []).some((l) => l.wave) ? "sur chaque ligne" : "—"), I(Smartphone, "ciel")],
    ["Exécutant du paiement", d.executantNom || "—", I(UserCheck, "vert")], ["Mode", d.mode || "—", I(Wallet, "violet")],
    ["Demande formulée par", d.demandeur?.nom || "—", I(User, "ardoise")], ["Service · poste", `${d.service} · ${d.poste || t.poste}`, I(Layers, "indigo")],
    ["Camion(s) / engin(s)", pastillesCamions.length ? <ListePastilles elements={pastillesCamions} /> : "—", { ...I(Truck, "bleu"), large: pastillesCamions.length > 1 }], ["Palier", d.palier || "", I(Flag, "ambre")],
    ["Fournisseur / prestataire", d.fournisseur || "— manquant", I(Store, d.fournisseur ? "orange" : "rose")],
    chauffeurs.length > 0 && [libelleConcernes(d, chauffeurs.length), <ListePastilles elements={pastillesChauffeurs} />, { ...I(UserCheck, "sarcelle"), large: chauffeurs.length > 1 }],
    d.posteHse && ["Poste de dépense HSE", d.posteHse, I(ShieldAlert, "rose")],
    d.modele && ["Véhicule", d.modele, I(Truck, "bleu")], d.cause && ["Cause", d.cause, I(AlertTriangle, "rose")], d.devis && ["Devis comparés", d.devis, I(FileText, "violet")],
  ].filter(Boolean);

  return (
    <div className="space-y-4">
      {retour}
      {alerteAchatMaintenance(d) && (
        <div className="rounded-2xl px-4 py-3 text-sm font-black text-white shadow-md flex items-center gap-2" style={{ backgroundColor: COULEUR_ALERTE_MAINTENANCE }}><AlertTriangle className="w-5 h-5 shrink-0" />{TEXTE_ALERTE_MAINTENANCE}</div>
      )}
      {/* En-tête de la fiche (habillage du 09/11/2026) : mêmes informations qu'avant */}
      <EnTeteFiche Icone={IconeNature} surTitre={d.typeNom || t.nom} numero={d.num} montant={formatF(d.total)} montantLibelle="Total" couleur={couleur}
        etiquette={<EtiquetteEtat d={d} className="text-xs" />} titre={d.objet}
        meta={[<span key="s" className="inline-flex items-center gap-1"><MapPin className="w-3 h-3 text-rose-600" />{d.site}</span>, <span key="d" className="inline-flex items-center gap-1"><CalendarDays className="w-3 h-3 text-sky-600" />{formatDate(d.date)}</span>,
          d.service && <span key="v" className="inline-flex items-center gap-1"><Layers className="w-3 h-3 text-indigo-600" />{d.service}</span>,
          d.mode && <span key="m" className="inline-flex items-center gap-1"><Wallet className="w-3 h-3 text-violet-600" />{d.mode}</span>,
          d.benef && <span key="b" className="inline-flex items-center gap-1"><User className="w-3 h-3 text-teal-600" />{d.benef}</span>]}>
        {etapesTotal > 0 && d.statut !== "annule" && (
          <div className="rounded-xl bg-slate-50 border border-slate-100 px-3 py-2">
            <div className="flex items-center justify-between text-[11px] font-bold text-slate-600"><span>Avancement de la demande</span><span className="tabular-nums">{etapesFaites} / {etapesTotal} étapes</span></div>
            <div className="mt-1 h-2 rounded-full bg-white ring-1 ring-slate-200 overflow-hidden"><div className="h-full rounded-full" style={{ width: `${Math.round((etapesFaites / etapesTotal) * 100)}%`, backgroundColor: d.statut === "refuse" ? "#DC2626" : couleur }} /></div>
          </div>
        )}
        {chauffeurs.length > 0 && <div className="text-sm flex items-center gap-1.5">{/^hse\b/i.test(String(d.service || "").trim()) ? <User className="w-4 h-4 text-slate-500 shrink-0" /> : <Truck className="w-4 h-4 text-slate-500 shrink-0" />}{libelleConcernes(d, chauffeurs.length)} : <b>{chauffeurs.length === 1 ? pastillesChauffeurs[0].titre : `${chauffeurs.length} personnes`}</b>{chauffeurs.length > 1 && <span className="text-xs text-slate-500">(détail ci-dessous)</span>}</div>}
        {e && <div className="text-sm flex items-start gap-1.5 rounded-xl bg-ls-orange-50 border border-ls-orange-200 text-ls-orange-900 px-3 py-2"><Clock className="w-4 h-4 mt-0.5 shrink-0" /><span>En attente de : <b>{e.label}</b> — {nomsDesRoles(e, utilisateurs)}</span></div>}
        {d.statut === "refuse" && d.refus && (
          <div className="flex gap-2 rounded-xl bg-red-50 border border-red-200 border-l-4 border-l-red-500 px-3 py-2 text-sm text-red-900">
            {paiementRefuse(d) ? <Undo2 className="w-4 h-4 shrink-0 mt-0.5" /> : <XCircle className="w-4 h-4 shrink-0 mt-0.5" />}
            <span className="min-w-0"><b>{paiementRefuse(d) ? "Paiement refusé" : "Motif du refus"} :</b> {d.refus.motif}{paiementRefuse(d) ? " — à corriger puis renvoyer" : ""}{d.refus.by?.nom ? <span className="block text-xs text-red-700/80">{d.refus.by.nom}{d.refus.at ? ` · ${formatDateHeure(d.refus.at)}` : ""}</span> : null}</span>
          </div>
        )}
        {d.statut === "attente" && fournisseurManquant(d) && (
          <div className="flex gap-2 rounded-xl bg-red-50 border border-red-200 px-3 py-2 text-sm font-bold text-red-700">
            <Store className="w-4 h-4 shrink-0 mt-0.5" /><span>Fournisseur manquant : validation bloquée. Le demandeur (ou la DG) doit modifier la demande pour l’indiquer.</span>
          </div>
        )}
        {sansRecuEnAttente(d) && (
          <div className="rounded-xl border border-amber-300 border-l-[5px] border-l-amber-500 bg-amber-50 p-2.5 text-sm text-amber-900">
            <b>Sans reçu</b> — {d.justificatif.motif} ({d.justificatif.by?.nom}). Validation manuelle de la Direction attendue.
            {(utilisateur?.roles || []).includes("DG") && <div className="flex gap-2 mt-1.5">
              <button disabled={!online} onClick={async () => { try { await commandeCaisse("deciderSansRecuDemande", { id: d.id, decision: "valider" }); onToast("Opération sans reçu validée"); } catch (e) { onToast("❌ " + messageErreur(e), "err"); } }} className="px-3 py-1.5 rounded-full bg-gradient-to-r from-emerald-600 to-emerald-500 text-white text-xs font-bold shadow-sm">Valider sans reçu</button>
              <button disabled={!online} onClick={async () => { const m = (await demanderTexte("Motif du refus : le justificatif sera de nouveau attendu.", { titre: "Refuser l'opération sans reçu", ok: "Refuser", danger: true })); if (!m) return; try { await commandeCaisse("deciderSansRecuDemande", { id: d.id, decision: "refuser", note: m }); onToast("Refusé : justificatif attendu"); } catch (e) { onToast("❌ " + messageErreur(e), "err"); } }} className="px-3 py-1.5 rounded-full bg-white border border-red-300 text-red-700 text-xs font-bold">Refuser</button>
            </div>}
          </div>
        )}
        {d.justificatif?.sansRecu && d.justificatif.validation === "validee" && <div className="text-xs text-emerald-800">Sans reçu validé par {d.justificatif.validePar?.nom} — {d.justificatif.motif}</div>}
        {d.statut === "annule" && d.annulation && (
          <div className="flex gap-2 rounded-xl bg-violet-50 border border-violet-200 border-l-4 border-l-violet-600 px-3 py-2 text-sm text-violet-900">
            <Ban className="w-4 h-4 shrink-0 mt-0.5" /><span className="min-w-0">Annulée par <b>{d.annulation.by?.nom}</b>{d.annulation.motif ? ` : ${d.annulation.motif}` : ""}</span>
          </div>
        )}
        {d.statut === "valide" && (acomptesDe(d).length > 0 || recusDe(d).length > 0) && (
          <div className="rounded-2xl border p-3 space-y-2" style={{ borderColor: "#B05CE066", backgroundColor: "#B05CE00F" }}>
            <div className="h-2 rounded-full bg-white overflow-hidden ring-1 ring-purple-100"><div className="h-full rounded-full bg-gradient-to-r from-emerald-500 to-emerald-400" style={{ width: `${d.total ? Math.min(100, (montantPaye(d) / d.total) * 100) : 0}%` }} /></div>
            <div className="grid grid-cols-3 gap-2 text-center">
              <div className="rounded-xl bg-white border border-slate-200 py-1.5"><div className="text-[10px] font-bold text-slate-500">Total</div><div className="font-black text-sm">{formatF(d.total)}</div></div>
              <div className="rounded-xl bg-white border border-slate-200 py-1.5"><div className="text-[10px] font-bold text-slate-500">Déjà payé</div><div className="font-black text-sm text-emerald-700">{formatF(montantPaye(d))}</div></div>
              <div className="rounded-xl bg-white border border-slate-200 py-1.5"><div className="text-[10px] font-bold text-slate-500">Reste à payer</div><div className="font-black" style={{ color: resteAPayer(d) ? "#8E2BC4" : "#00B050" }}>{formatF(resteAPayer(d))}</div></div>
            </div>
            {acomptesDe(d).length > 0 && (
              <div className="space-y-1">
                <div className="text-xs font-black text-slate-600">Acomptes</div>
                {acomptesDe(d).map((a, i) => (
                  <div key={a.id || i} className="text-xs bg-white rounded-xl border border-slate-200 border-l-4 border-l-purple-400 px-2.5 py-1.5">
                    <b>{i + 1}. {String(a.date || "").split("-").reverse().join("/")} · {formatF(a.montant)}</b> · {a.mode}{a.ref ? ` · réf. ${a.ref}` : ""} · {a.by?.nom}{a.solde ? " · solde" : ""}
                    <div className="flex flex-wrap gap-1.5 mt-0.5">{(a.recus || []).length ? a.recus.map((r, k) => <a key={k} href={r.url} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 text-ls-blue-700 font-bold underline">{r.pdf ? <FileText className="w-3.5 h-3.5" /> : <ImageIcone className="w-3.5 h-3.5" />} Reçu {k + 1}</a>) : <span className="text-amber-700 font-bold">Reçu à joindre</span>}</div>
                  </div>
                ))}
              </div>
            )}
            {recusDe(d).length > 0 && (
              <div className="text-xs"><b>Reçus de paiement ({recusDe(d).length}) :</b> {recusDe(d).map((r, k) => <a key={r.id || k} href={r.photo?.url} target="_blank" rel="noreferrer" className="ml-1.5 inline-flex items-center gap-1 text-ls-blue-700 font-bold underline">{r.photo?.pdf ? <FileText className="w-3.5 h-3.5" /> : <ImageIcone className="w-3.5 h-3.5" />} {r.photo?.nom || `Reçu ${k + 1}`}</a>)}</div>
            )}
          </div>
        )}
        {d.statut === "valide" && (
          <div className="flex flex-wrap gap-3 text-sm font-bold">
            {d.paiement ? <span className="flex items-center gap-1 px-3 py-1 rounded-full bg-emerald-50 border border-emerald-200 text-emerald-800"><Check className="w-4 h-4" /> Payé le {formatDateHeure(d.paiement.at)}</span>
              : <span className="flex items-center gap-1 px-3 py-1 rounded-full bg-ls-blue-50 border border-ls-blue-200 text-ls-blue-800"><Banknote className="w-4 h-4" /> À payer{d.executantNom ? ` par ${d.executantNom}` : ""}</span>}
          </div>
        )}
        {estDemandeMaintenance(d) && d.sansProforma && !estRepriseMaintenance(d) && (
          <div className="flex gap-2 rounded-xl bg-orange-50 border border-orange-200 px-3 py-2 text-sm text-orange-900"><FileText className="w-4 h-4 shrink-0 mt-0.5" /><span><b>Sans proforma</b>{d.motifSansProforma ? ` — motif : ${d.motifSansProforma}` : ""}</span></div>
        )}
        {manque.length > 0 && (
          <div className="flex gap-2 rounded-xl bg-amber-50 border border-amber-200 border-l-4 border-l-amber-500 px-3 py-2 text-sm font-bold text-amber-900"><Paperclip className="w-4 h-4 shrink-0 mt-0.5" /><span>À joindre : {manque.join(" et ")}</span></div>
        )}
      </EnTeteFiche>

      {d.infos?.echanges?.length > 0 && <EchangesInfos d={d} onZoom={setZoom} />}
      {estRepriseMaintenance(d) && <OrigineMaintenance o={d.origine} onZoom={setZoom} />}
      {d.origine?.type === "lot_rations" && (
        <a href="/?module=pointage" className="flex items-start gap-2 rounded-2xl bg-ls-blue-50 border border-ls-blue-200 shadow-sm p-3 text-sm font-bold text-ls-blue-800"><Utensils className="w-4 h-4 mt-0.5 shrink-0" />
          Lot de rations : le reçu sur site, les émargements et le reliquat se suivent dans Pointage &gt; Rations &gt; Remise sur site.
        </a>
      )}
      {d.repetition?.achats?.length > 0 && (
        <div className="rounded-2xl border border-orange-200 border-l-[5px] border-l-orange-500 bg-orange-50 p-3 text-sm text-orange-900 space-y-1">
          <b className="flex items-center gap-1.5"><Repeat className="w-4 h-4" />Achat répété ({d.repetition.jours} jours)</b>
          {d.repetition.achats.map((r, i) => <div key={i}>• {texteRepetition(r)}</div>)}
          <div><b>Motif :</b> {d.repetition.motif || "non indiqué (achat saisi dans la Maintenance)"}</div>
        </div>
      )}

      {/* Point 6 : simple information, la validation reste possible ; le paiement Wave attendra un approvisionnement */}
      {(d.statut === "attente" || (d.statut === "valide" && !d.paiement)) && compteDuMode(d.mode) === "wave" && soldeWaveInsuffisant(soldeWave, d.total) && (
        <div className="rounded-2xl border border-amber-200 border-l-[5px] border-l-amber-500 bg-amber-50 p-3 text-sm text-amber-900">
          <b>Solde Wave insuffisant</b> ({formatF(soldeWave)}).{" "}
          {d.statut === "attente" ? "Vous pouvez valider quand même ; le paiement attendra un approvisionnement." : "Le paiement par Wave attend un approvisionnement."}
        </div>
      )}
      {doublons.length > 0 && (
        <div className="rounded-2xl border border-amber-200 border-l-[5px] border-l-amber-500 bg-amber-50 p-3 text-sm text-amber-900 space-y-1">
          <b className="flex items-center gap-1.5"><AlertTriangle className="w-4 h-4" />Alerte rations</b>
          {doublons.map((m) => <div key={m}>• {m}</div>)}
        </div>
      )}
      {d.origine?.pdr && d.statut === "attente" && (
        <a href={`/?module=maintenance&vue=pieces&pdr=${encodeURIComponent(d.origine.pdr)}`} className="flex items-start gap-2 rounded-2xl bg-ls-blue-50 border border-ls-blue-200 shadow-sm p-3 text-sm font-bold text-ls-blue-800"><Wrench className="w-4 h-4 mt-0.5 shrink-0" />
          Ouvrir la demande d'achat {d.origine.pdr} dans la Maintenance (ticket de la panne, renvoi pour correction…)
        </a>
      )}
      {accordFinalPdrReserve(d, utilisateur) && (
        <div className="rounded-2xl bg-amber-50 border border-amber-200 border-l-[5px] border-l-amber-500 p-3 text-sm text-amber-900">
          <b>Accord final réservé à M. ou Mme SOULAMA.</b> Le compte support ne peut pas le donner : ils voient le bouton « Valider » ici (Caisse) et dans Maintenance &gt; Demandes d'achat.
        </div>
      )}
      {/* Validation bien visible (demande du 22/10/2026) : décisions du valideur dans un encadré vert */}
      {boutons.some((b) => ["valider", "validerPdr", "refuser", "infos"].includes(b.k)) && boutons.some((b) => ["valider", "validerPdr"].includes(b.k)) && (
        <EncadreAValider etape={e?.label} montant={formatF(d.total)}
          consignes={d.origine?.pdr ? "Demande d'achat de la Maintenance : votre visa est enregistré ici et dans la Maintenance." : "Vérifiez la demande (lignes, pièces jointes, bénéficiaire), puis choisissez."}>
          {boutons.filter((b) => ["valider", "validerPdr"].includes(b.k)).map((b) => (
            <BoutonDecision key={b.k} disabled={!online} onClick={() => setAction(b.k)}><Check className="w-5 h-5" /> Valider cette demande</BoutonDecision>
          ))}
          <div className="grid grid-cols-2 gap-2">
            {boutons.filter((b) => b.k === "infos").map((b) => <BoutonDecision key={b.k} couleur="violet" disabled={!online} onClick={() => setAction(b.k)}>❓ Demander des infos</BoutonDecision>)}
            {boutons.filter((b) => b.k === "refuser").map((b) => <BoutonDecision key={b.k} couleur="rouge" disabled={!online} onClick={() => setAction(b.k)}><X className="w-5 h-5" /> Refuser</BoutonDecision>)}
          </div>
        </EncadreAValider>
      )}
      {boutons.length > 0 && (
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
          {boutons.filter((b) => !(boutons.some((x) => ["valider", "validerPdr"].includes(x.k)) && ["valider", "validerPdr", "refuser", "infos"].includes(b.k))).map((b) => (
            <button key={b.k} disabled={!online} onClick={() => (b.k === "modifier" ? onModifier(d) : setAction(b.k))}
              className={`flex items-center justify-center gap-2 py-3 px-3 rounded-xl font-bold text-sm disabled:opacity-40 ${b.cls}`}>
              <b.icone className="w-4 h-4 shrink-0" /> <span className="truncate">{b.label}</span>
            </button>
          ))}
          {!online && <p className="text-xs text-ls-orange-700 font-bold sm:col-span-2 rounded-xl bg-ls-orange-50 border border-ls-orange-200 px-3 py-2">Connexion Internet requise pour agir sur une demande.</p>}
        </div>
      )}

      <Carte titre="Circuit" Icone={ListChecks} classe={TEINTES_ETAPES.bleu}>
        <Frise>
          {(d.circuit || []).map((s, i) => {
            const etat = s.fait ? "fait" : d.statut === "attente" && i === d.etape ? "encours" : d.statut === "refuse" && i === d.etape ? "refuse" : "";
            return (
              <Etape key={i} n={i + 1} etat={etat} titre={s.label} qui={nomsDesRoles(s, utilisateurs)}
                detail={s.fait ? `Validé par ${s.fait.by?.nom || "—"} · ${formatDateHeure(s.fait.at)}${s.fait.note ? ` · « ${s.fait.note} »` : ""}`
                  : etat === "refuse" && d.refus ? `Refusé par ${d.refus.by?.nom || "—"} · ${formatDateHeure(d.refus.at)}` : ""} />
            );
          })}
          <Etape n={(d.circuit || []).length + 1} etat={d.paiement ? "fait" : d.statut === "valide" ? "encours" : ""} titre="Paiement"
            qui={[d.executantNom, d.mode].filter(Boolean).join(" · ")}
            detail={d.paiement ? `Payé par ${d.paiement.by?.nom || "—"} · ${formatDateHeure(d.paiement.at)}${d.paiement.ref ? ` · réf. ${d.paiement.ref}` : ""}` : ""} />
          <Etape n={(d.circuit || []).length + 2} etat={aRecuPaiement(d) ? "fait" : d.paiement && d.statut === "valide" ? "encours" : ""}
            titre="Reçu de paiement (caisse)" qui={aRecuPaiement(d) ? "" : "reçu, ou preuve de transfert Wave / bancaire"}
            detail={d.paiement?.photo ? "Joint au paiement" : signe(d.recuPaiement || d.recu)} />
          <Etape n={(d.circuit || []).length + 3} etat={aJustificatif(d) ? "fait" : d.paiement && d.statut === "valide" ? "encours" : ""}
            titre={exigePhotoArticles(d) ? "Pièce justificative et photo des articles (demandeur)" : "Pièce justificative (demandeur)"}
            qui={aJustificatif(d) ? "" : "facture, reçu d'achat ou reçu de prestation (pas la preuve Wave)"}
            detail={[libelleNatureJustificatif(d.justificatif), signe(d.justificatif || d.recu)].filter(Boolean).join(" · ")} />
        </Frise>
      </Carte>

      {d.proformas?.length > 0 && (
        <Carte titre={`Proformas (${d.proformas.length})`} Icone={FileText} classe={TEINTES_ETAPES.violet}>
          <ul className="space-y-2">
            {d.proformas.map((p, i) => (
              <li key={p.id || i}>
                <button onClick={() => (p.pdf ? window.open(p.url, "_blank", "noopener") : setZoom(p.url))}
                  className={`w-full text-left rounded-xl border-2 p-2.5 flex items-center gap-2 ${p.retenue ? "border-emerald-500 bg-emerald-50" : "border-slate-200"}`}>
                  <FileText className="w-5 h-5 text-ls-blue-600 shrink-0" />
                  <span className="flex-1 min-w-0">
                    <span className="block text-sm font-bold text-slate-900 truncate">{p.fournisseur || `Proforma ${i + 1}`}</span>
                    <span className="block text-[11px] text-slate-500 truncate">{p.pdf ? "PDF" : "Image"}{p.nom ? ` · ${p.nom}` : ""}</span>
                  </span>
                  <span className="text-right shrink-0">
                    <span className="block text-sm font-black">{formatF(p.montant)}</span>
                    {p.retenue && <span className="block text-[11px] font-black text-emerald-700">Retenue</span>}
                  </span>
                </button>
              </li>
            ))}
          </ul>
        </Carte>
      )}

      <Carte titre={`Détail (${(d.lignes || []).length} ligne${(d.lignes || []).length > 1 ? "s" : ""})`} Icone={Receipt} classe={TEINTES_ETAPES.orange}>
        {/* Tableau commun (v276) : en-tête, lignes alternées, défilement sur téléphone */}
        <Tableau lignes={d.lignes || []} cle={(l, i) => i} vide="Aucune ligne." largeurMin={avecEngins ? 300 : 260}
          colonnes={[
            { titre: "Libellé", rendu: (l) => (
              <>
                {l.piece ? <LibellePiece l={l} /> : l.lib}{l.nature && !String(l.lib || "").includes(l.nature) ? ` · ${l.nature}` : ""}
                {l.chauffeur && <span className="block text-xs text-slate-500">Chauffeur : <b className="text-slate-700">{l.chauffeur}</b></span>}
                {l.wave && <span className="block text-xs text-slate-500">N° Wave : <b className="font-mono text-slate-700">{l.wave}</b></span>}
              </>
            ) },
            ...(avecEngins ? [{ titre: "Immatriculation", rendu: (l) => (enginDeLigne(l) ? <span className="inline-flex items-center gap-1 rounded-md bg-ls-blue-50 text-ls-blue-800 px-1.5 py-0.5 font-mono text-xs font-bold whitespace-nowrap"><Truck className="w-3 h-3" />{enginDeLigne(l)}</span> : <span className="text-slate-400">—</span>) }] : []),
            { titre: "Montant", classe: "text-right", rendu: (l) => <span className="whitespace-nowrap font-semibold">{formatF(l.mt)}</span> },
          ]} />
        {d.frais > 0 && (
          <div className="grid grid-cols-2 gap-2">
            <div className="rounded-xl bg-slate-50 border border-slate-100 px-3 py-2"><div className="text-[10.5px] font-bold text-slate-500">Lignes</div><div className="font-black text-sm whitespace-nowrap">{formatF(Number(d.total || 0) - Number(d.frais || 0))}</div></div>
            <div className="rounded-xl bg-sky-50 border border-sky-100 px-3 py-2"><div className="text-[10.5px] font-bold text-sky-700">Frais de transfert</div><div className="font-black text-sm whitespace-nowrap text-sky-900">{formatF(d.frais)}</div></div>
          </div>
        )}
        <div className="flex items-center justify-between gap-2 rounded-2xl bg-gradient-to-r from-ls-blue-700 to-ls-blue-500 text-white font-black px-3 py-3 shadow-md"><span>Total à décaisser</span><span className="text-base whitespace-nowrap">{formatF(d.total)}</span></div>
      </Carte>

      {d.groupe?.length > 0 && (
        <Carte titre={d.groupe.some((p) => p.lib) ? `Détail du transport (${d.groupe.length} ligne${d.groupe.length > 1 ? "s" : ""})` : `Paiement groupé (${d.groupe.length} personnes)`} Icone={d.groupe.some((p) => p.lib) ? Truck : Users} classe={TEINTES_ETAPES.sarcelle}>
          <Tableau lignes={d.groupe} cle={(p, i) => i} largeurMin={d.groupe.some((p) => p.lib) ? 460 : 320}
            colonnes={[
              ...(d.groupe.some((x) => x.lib) ? [{ titre: "Libellé", rendu: (p) => p.lib || "—" }] : []),
              { titre: d.groupe.some((x) => x.lib) ? "Chauffeur" : "Personne", rendu: (p) => <span className="font-medium">{p.nom}</span> },
              { titre: "N° Wave", rendu: (p) => <span className="font-mono text-xs text-slate-600 whitespace-nowrap">{p.wave || "—"}</span> },
              { titre: "Montant", classe: "text-right", rendu: (p) => <b className="whitespace-nowrap">{formatF(p.montant)}</b> },
            ]} />
        </Carte>
      )}

      <Carte titre="Informations" Icone={ClipboardList} classe={TEINTES_ETAPES.bleu}>
        <GrilleInfos items={info} />
        <dl className="grid grid-cols-2 gap-x-3 gap-y-2.5 empty:hidden">
          {autresBeneficiaires.length > 0 && (
            <div className="col-span-2">
              <dt className="text-[11px] font-bold text-slate-500">{chauffeurs.length ? "Autres bénéficiaires des rations" : "Bénéficiaires des rations"} ({autresBeneficiaires.length})</dt>
              <dd><ListePastilles elements={autresBeneficiaires.map((n) => pastillePersonne(n, posteDe(n), User))} /></dd>
            </div>
          )}
          {d.obs && <div className="col-span-2 rounded-xl bg-amber-50 border border-amber-200 px-3 py-2"><dt className="text-[10.5px] font-bold text-amber-800">Observations</dt><dd className="text-sm text-slate-900 whitespace-pre-wrap">{d.obs}</dd></div>}
        </dl>
      </Carte>

      <Carte titre={`Photos (${toutesPhotos.length})`} Icone={Camera} classe={TEINTES_ETAPES.ciel}>
        {toutesPhotos.length ? (
          <div className="grid grid-cols-3 gap-2">
            {toutesPhotos.map((p, i) => (
              <button key={`${p.id}-${i}`} onClick={() => setZoom(p.url)} className="relative aspect-square rounded-xl overflow-hidden bg-slate-100 ring-1 ring-slate-200 hover:ring-2 hover:ring-ls-blue-400 shadow-sm">
                <img src={p.url} alt="" loading="lazy" className="w-full h-full object-cover" />
                <span className="absolute bottom-0 inset-x-0 bg-black/60 text-white text-[10px] px-1 py-0.5 truncate">{p.label || "Photo"}</span>
              </button>
            ))}
          </div>
        ) : <p className="rounded-2xl border-2 border-dashed border-slate-200 p-4 text-center text-xs text-slate-500"><Inbox className="w-6 h-6 mx-auto text-slate-300 mb-1" />Aucune photo.</p>}
      </Carte>

      <Carte titre="Historique" Icone={History} classe={TEINTES_ETAPES.ardoise}>
        <HistoriqueFiche lignes={[...(d.histo || [])].reverse().map((h) => ({ quand: formatDateHeure(h.at), titre: h.action, par: h.by?.nom || "—", note: h.note }))} />
      </Carte>

      <BoutonPdf label="Télécharger la fiche (PDF)" onToast={onToast}
        onExporter={() => exporterFicheDemande(d, { config, auteur: utilisateur.nom, autres: toutes })} />

      {action && <FenetreAction action={action} d={d} config={config} utilisateur={utilisateur} onToast={onToast} onClose={() => setAction(null)} />}
      {zoom && <Visionneuse url={zoom} onClose={() => setZoom(null)} />}
    </div>
  );
}

/** Icône de la nature de la demande dans l'en-tête (composant stable par nom d'icône) */
const ICONES_NATURE = new Map();
function iconeNature(nom) {
  if (!ICONES_NATURE.has(nom)) ICONES_NATURE.set(nom, function IconeNatureDemande(p) { return <IconeType nom={nom} {...p} />; });
  return ICONES_NATURE.get(nom);
}

/** Ligne « pièce » : icône de la pièce (pas de photo par ligne) et libellé */
function LibellePiece({ l }) {
  const I = iconeArticle(l.piece.nom, l.piece.fam);
  return (
    <span className="flex items-start gap-2">
      <span className="w-7 h-7 rounded-md bg-ls-blue-50 flex items-center justify-center shrink-0"><I className="w-4 h-4 text-ls-blue-600" /></span>
      <span>{l.lib}</span>
    </span>
  );
}

const Etape = EtapeFrise;

/** Fenêtres d'action : valider, refuser, payer, reçu, annuler */
function FenetreAction({ action, d, config, utilisateur, onToast, onClose }) {
  const e = etapeCourante(d);
  const [note, setNote] = useState("");
  const [code, setCode] = useState("");
  // Annulation par la RAF ou la Direction : motif obligatoire (point 9)
  const motifAnnulation = action === "annuler" && !annulationParDemandeur(d, utilisateur);
  const [mode, setMode] = useState(modeImpose(d.type, d.mode, config.modes));
  const [ref, setRef] = useState("");
  const [photo, setPhoto] = useState(null);
  const [photoArticles, setPhotoArticles] = useState(null);
  const [photosInfos, setPhotosInfos] = useState([]);
  // Point 15 : pas de reçu (dépannage sur la route, paiement sur place) → motif, validation de la Direction
  const [sansRecu, setSansRecu] = useState(false);
  // Nature de la pièce justificative (facture, reçu d'achat, reçu de prestation) : jamais la preuve de transfert Wave
  const [natureJustif, setNatureJustif] = useState("");
  // Acompte et reçus multiples (SAF, 23/10/2026)
  const [montantAcompte, setMontantAcompte] = useState("");
  const [dateAcompte, setDateAcompte] = useState(new Date().toISOString().slice(0, 10));
  const [fichiersRecus, setFichiersRecus] = useState([]);
  const [acompteId, setAcompteId] = useState("");
  const articles = action === "justificatif" && exigePhotoArticles(d);
  const estDocument = action === "recuPaiement" || action === "justificatif";
  const [erreurAction, setErreurAction] = useState("");
  const [enCours, setEnCours] = useState("");

  const titres = {
    valider: `Valider — ${e?.label || ""}`, validerPdr: `Valider — ${e?.label || ""}`, refuser: `Refuser la demande ${d.num}`, payer: `Marquer payé — ${d.num}`,
    refusPaiement: `Refuser le paiement — ${d.num}`, acompte: `Acompte — ${d.num}`, recuPaiement: `Reçu de paiement — ${d.num}`, justificatif: `Pièce justificative — ${d.num}`, annuler: `Annuler la demande ${d.num}`,
    infos: `Demander des informations — ${d.num}`, repondre: `Informations demandées — ${d.num}`,
  };
  const question = [...(d.infos?.echanges || [])].reverse().find((x) => x.sorte === "question");

  const confirmer = async () => {
    setErreurAction("");
    if ((action === "refuser" || action === "refusPaiement") && note.trim().length < 4) { onToast("Indiquez le motif du refus", "err"); return; }
    if (action === "infos" && note.trim().length < 5) { onToast("Précisez les informations demandées", "err"); return; }
    if (action === "repondre" && note.trim().length < 2 && !photosInfos.length) { onToast("Indiquez les informations demandées (texte ou photo)", "err"); return; }
    if (motifAnnulation && note.trim().length < 4) { onToast("Indiquez le motif de l’annulation", "err"); return; }
    if ((action === "payer" || action === "acompte") && !codeCaisseValide(code)) { onToast("Saisissez votre code de caisse", "err"); return; }
    if (action === "acompte") { const m = controlerAcompte(d, montantSaisi(montantAcompte)); if (m) { onToast(m, "err"); return; } }
    if (action === "recuPaiement" && !fichiersRecus.length) { onToast("Choisissez au moins un reçu (photo ou PDF)", "err"); return; }
    const sansRecuOk = action === "justificatif" && sansRecu;
    if (articles && !photoArticles && !sansRecuOk) { onToast("Ajoutez la photo des articles achetés", "err"); return; }
    if (action === "justificatif" && !sansRecuOk && !NATURES_JUSTIFICATIF[natureJustif]) { onToast(MESSAGE_NATURE_JUSTIFICATIF, "err"); return; }
    if (sansRecuOk && note.trim().length < 4) { onToast("Indiquez le motif d’absence de reçu", "err"); return; }
    if (estDocument && action !== "recuPaiement" && !photo && !sansRecuOk) { onToast(action === "recuPaiement" ? "Choisissez la photo du reçu de paiement" : "Choisissez la photo de la pièce justificative", "err"); return; }
    try {
      let refPhoto = null;
      if (photo) {
        setEnCours("Envoi de la photo…");
        refPhoto = await envoyerPhotoCaisse(await compresserImage(photo), action === "justificatif" ? "Pièce justificative" : "Reçu de paiement");
      }
      let refArticles = null;
      if (articles) {
        setEnCours("Envoi de la photo des articles…");
        refArticles = await envoyerPhotoCaisse(await compresserImage(photoArticles), "Articles achetés");
      }
      const refsInfos = [];
      for (const [i, f] of photosInfos.entries()) {
        setEnCours(`Envoi de la photo ${i + 1} / ${photosInfos.length}…`);
        refsInfos.push(await envoyerPhotoCaisse(await compresserImage(f), "Informations complémentaires"));
      }
      setEnCours("Enregistrement…");
      if (action === "infos") await commandeCaisse("demanderInfosDemande", { id: d.id, question: note });
      if (action === "repondre") await commandeCaisse("repondreInfosDemande", { id: d.id, reponse: note, photos: refsInfos });
      if (action === "valider") await commandeCaisse("validerDemande", { id: d.id, note });
      if (action === "validerPdr") await commandeCaisse("deciderDemandePieces", { id: d.origine.pdr, decision: "valider", note });
      if (action === "refuser") await commandeCaisse("refuserDemande", { id: d.id, motif: note });
      if (action === "refusPaiement") await commandeCaisse("refuserPaiementDemande", { id: d.id, motif: note });
      if (action === "payer") await commandeCaisse("payerDemande", { id: d.id, mode, ref, photo: refPhoto, code });
      if (action === "acompte") {
        const recu = fichiersRecus[0] ? await envoyerProforma(fichiersRecus[0]) : null;
        await commandeCaisse("payerAcompteDemande", { id: d.id, montant: montantSaisi(montantAcompte), date: dateAcompte, mode, ref, photo: recu ? { ...recu, label: "Reçu de paiement" } : null, code });
      }
      if (action === "recuPaiement") {
        const recus = [];
        for (const [i, f] of fichiersRecus.entries()) { setEnCours(`Envoi du reçu ${i + 1} / ${fichiersRecus.length}…`); recus.push({ ...(await envoyerProforma(f)), label: "Reçu de paiement" }); }
        setEnCours("Enregistrement…");
        await commandeCaisse("joindreRecuPaiementDemande", { id: d.id, photos: recus, note, acompteId });
      }
      if (action === "justificatif") await commandeCaisse("joindreJustificatifDemande", sansRecuOk ? { id: d.id, photo: refPhoto, sansRecu: note } : { id: d.id, photo: refPhoto, photoArticles: refArticles, note, nature: natureJustif });
      if (action === "annuler") await commandeCaisse("annulerDemande", { id: d.id, motif: note });
      onToast({ valider: "Validation enregistrée", validerPdr: "Validation enregistrée (aussi dans la Maintenance)", refuser: "Demande refusée", refusPaiement: "Paiement refusé — demande renvoyée au demandeur", payer: "Paiement enregistré", acompte: "Acompte enregistré", recuPaiement: "Reçu de paiement enregistré",
        justificatif: "Pièce justificative enregistrée", annuler: "Demande annulée",
        infos: "Demande d’informations envoyée au demandeur", repondre: "Informations envoyées" }[action]);
      onClose();
    } catch (err) {
      onToast("❌ " + messageErreur(err), "err");
      setErreurAction(messageErreur(err));
    } finally {
      setEnCours("");
    }
  };

  const fichierPhoto = (label, requis) => (
    <Champ label={label} requis={requis}>
      <input type="file" accept="image/*" onChange={(ev) => setPhoto(ev.target.files?.[0] || null)} className="block w-full text-sm" />
    </Champ>
  );

  return (
    <Fenetre titre={titres[action]} onClose={() => !enCours && onClose()}>
      <EncadreRefus message={erreurAction} />
      <p className="text-sm text-slate-600">{d.num} · {d.objet} · <b>{formatF(d.total)}</b> pour {d.benef}{d.wave ? ` · ${d.wave}` : ""}</p>
      {action === "validerPdr" && <p className="text-xs text-slate-600">Demande d'achat de la Maintenance ({d.origine?.pdr}) : votre visa est enregistré dans la Maintenance et ici.</p>}
      {(action === "valider" || action === "validerPdr") && (
        <Champ label="Commentaire (facultatif)"><input value={note} onChange={(ev) => setNote(ev.target.value)} placeholder="ex. OK, à déduire du salaire" className={classeChamp} /></Champ>
      )}
      {action === "refuser" && (
        <Champ label="Motif du refus" requis>
          <textarea value={note} onChange={(ev) => setNote(ev.target.value)} rows={3} placeholder="ex. Devis comparatif manquant / doublon / montant hors barème" className={classeChamp} />
        </Champ>
      )}
      {action === "refusPaiement" && (<>
        <p className="text-xs text-slate-600">La demande revient au demandeur, qui la corrige et la renvoie : elle repasse alors tout le circuit de validation. Le demandeur est prévenu.</p>
        <Champ label="Motif du refus de paiement" requis>
          <textarea value={note} onChange={(ev) => setNote(ev.target.value)} rows={3} placeholder="ex. numéro Wave erroné, bénéficiaire à corriger, montant différent de la facture" className={classeChamp} />
        </Champ>
      </>)}
      {action === "payer" && (
        <>
          <Champ label="Mode">
            <Select value={mode} onChange={(ev) => setMode(ev.target.value)} className={classeChamp}>{modesPermis(d.type, config.modes).map((m) => <option key={m}>{m}</option>)}</Select>
          </Champ>
          <Champ label="Référence / n° de transaction"><input value={ref} onChange={(ev) => setRef(ev.target.value)} placeholder="ex. Wave TXN… ou n° chèque" className={classeChamp} /></Champ>
          {fichierPhoto("Reçu de paiement ou preuve de transfert (Wave, banque) — sinon à joindre plus tard", false)}
          {utilisateur?.codeCaisse
            ? <ChampCode label="Mon code de caisse" valeur={code} onChange={setCode} />
            : <p className="text-sm font-bold text-red-700">Choisissez d’abord votre code de caisse : Paramètres → Mon code de caisse.</p>}
        </>
      )}
      {action === "acompte" && (
        <>
          <p className="text-sm text-slate-700">Total {formatF(d.total)} · déjà payé <b>{formatF(montantPaye(d))}</b> · reste à payer <b style={{ color: "#8E2BC4" }}>{formatF(resteAPayer(d))}</b></p>
          <div className="grid grid-cols-2 gap-2">
            <Champ label="Date du paiement" requis><input type="date" value={dateAcompte} max={new Date().toISOString().slice(0, 10)} onChange={(ev) => setDateAcompte(ev.target.value)} className={classeChamp} /></Champ>
            <Champ label="Montant payé (F)" requis><input inputMode="numeric" value={montantAcompte ? new Intl.NumberFormat("fr-FR").format(montantSaisi(montantAcompte)) : ""} onChange={(ev) => setMontantAcompte(ev.target.value)} className={classeChamp} /></Champ>
          </div>
          {montantAcompte && controlerAcompte(d, montantSaisi(montantAcompte)) && <p className="text-xs font-bold text-red-700">{controlerAcompte(d, montantSaisi(montantAcompte))}</p>}
          <Champ label="Mode"><Select value={mode} onChange={(ev) => setMode(ev.target.value)} className={classeChamp}>{modesPermis(d.type, config.modes).map((m) => <option key={m}>{m}</option>)}</Select></Champ>
          <Champ label="Référence / n° de transaction"><input value={ref} onChange={(ev) => setRef(ev.target.value)} placeholder="ex. Wave TXN…" className={classeChamp} /></Champ>
          <Champ label="Reçu de cet acompte (photo ou PDF, facultatif)"><input type="file" accept="image/*,application/pdf" onChange={(ev) => setFichiersRecus(ev.target.files?.[0] ? [ev.target.files[0]] : [])} className="block w-full text-sm" /></Champ>
          {utilisateur?.codeCaisse
            ? <ChampCode label="Mon code de caisse" valeur={code} onChange={setCode} />
            : <p className="text-sm font-bold text-red-700">Choisissez d’abord votre code de caisse : Paramètres → Mon code de caisse.</p>}
        </>
      )}
      {action === "recuPaiement" && (
        <>
          <Champ label="Reçus de paiement ou preuves de transfert (photo ou PDF, plusieurs possibles)" requis>
            <input type="file" multiple accept="image/*,application/pdf" onChange={(ev) => setFichiersRecus([...(ev.target.files || [])].slice(0, 10))} className="block w-full text-sm" />
            {fichiersRecus.length > 0 && <span className="text-xs text-slate-600">{fichiersRecus.length} fichier(s) choisi(s)</span>}
          </Champ>
          {acomptesDe(d).length > 0 && (
            <Champ label="Rattacher à l'acompte">
              <Select value={acompteId} onChange={(ev) => setAcompteId(ev.target.value)} recherche={false} className={classeChamp}>
                <option value="">Paiement de la demande (sans acompte précis)</option>
                {acomptesDe(d).map((a, i) => <option key={a.id} value={a.id}>{i + 1}. {String(a.date).split("-").reverse().join("/")} · {formatF(a.montant)}</option>)}
              </Select>
            </Champ>
          )}
          <Champ label="Note"><input value={note} onChange={(ev) => setNote(ev.target.value)} placeholder="ex. Wave TXN 4F2A…" className={classeChamp} /></Champ>
        </>
      )}
      {action === "justificatif" && (
        <>
          <label className="flex items-start gap-2 text-sm rounded-xl bg-amber-50 border border-amber-200 p-2.5"><input type="checkbox" checked={sansRecu} onChange={(e) => setSansRecu(e.target.checked)} className="mt-1" />
            <span><b>Pas de reçu</b> (dépannage sur la route, paiement sur place…) : indiquez le motif ci-dessous ; la Direction validera l’opération.</span></label>
          {sansRecu ? <Champ label="Motif d’absence de reçu" requis><input value={note} onChange={(ev) => setNote(ev.target.value)} className={classeChamp} placeholder="ex. soudure sur la route entre Bouaké et Korhogo, payée sur place" /></Champ> : <>
          <Champ label="Document joint" requis>
            <div className="space-y-1.5">
              {Object.entries(NATURES_JUSTIFICATIF).map(([k, l]) => (
                <label key={k} className={`flex items-center gap-2 text-sm rounded-xl border-2 p-2.5 cursor-pointer ${natureJustif === k ? "border-ls-blue-500 bg-ls-blue-50 font-bold shadow-sm" : "border-slate-200 bg-white"}`}>
                  <input type="radio" name="natureJustif" checked={natureJustif === k} onChange={() => setNatureJustif(k)} className="w-4 h-4" /> {l}
                </label>
              ))}
            </div>
          </Champ>
          <div className="rounded-xl bg-red-50 border border-red-200 border-l-[5px] border-l-red-500 p-2.5 text-xs text-red-800"><b>La preuve de transfert Wave n'est pas acceptée</b> comme pièce justificative : elle montre que l'argent a été envoyé, pas ce qu'il a payé. Joignez la facture ou le reçu remis par le fournisseur ou le prestataire.</div>
          {fichierPhoto(natureJustif ? `Photo : ${NATURES_JUSTIFICATIF[natureJustif].toLowerCase()}` : "Photo de la facture ou du reçu", true)}
          {articles && (
            <Champ label="Photo des articles achetés" requis>
              <input type="file" accept="image/*" onChange={(ev) => setPhotoArticles(ev.target.files?.[0] || null)} className="block w-full text-sm" />
            </Champ>
          )}
          <Champ label="Note"><input value={note} onChange={(ev) => setNote(ev.target.value)} placeholder="ex. Facture n° 0245 ETS SENE" className={classeChamp} /></Champ>
          </>}
        </>
      )}
      {action === "infos" && (
        <>
          <p className="text-xs text-slate-600">La demande reste en attente à cette étape, sans validation possible, jusqu’à la réponse du demandeur ({d.demandeur?.nom || "—"}), qui est prévenu.</p>
          <Champ label="Informations demandées" requis>
            <textarea value={note} onChange={(ev) => setNote(ev.target.value)} rows={3} placeholder="ex. Préciser la panne constatée, joindre la photo de l’ancienne pièce, nom du chauffeur…" className={classeChamp} />
          </Champ>
        </>
      )}
      {action === "repondre" && (
        <>
          {question && <div className="rounded-xl bg-purple-50 border border-purple-200 p-2.5 text-sm"><b>{question.by?.nom}</b> demande : {question.texte}</div>}
          <Champ label="Votre réponse" requis>
            <textarea value={note} onChange={(ev) => setNote(ev.target.value)} rows={3} className={classeChamp} />
          </Champ>
          <Champ label="Photos ou documents (facultatif)">
            <input type="file" accept="image/*" multiple onChange={(ev) => setPhotosInfos(Array.from(ev.target.files || []).slice(0, 10))} className="block w-full text-sm" />
          </Champ>
        </>
      )}
      {action === "annuler" && (
        <Champ label="Motif" requis={motifAnnulation}><input value={note} onChange={(ev) => setNote(ev.target.value)} placeholder="ex. Saisie en double" className={classeChamp} /></Champ>
      )}
      <div className="flex gap-2 pt-1">
        <button onClick={confirmer} disabled={!!enCours}
          className={`flex-1 flex items-center justify-center gap-2 py-3.5 rounded-2xl font-black text-white shadow-md disabled:from-slate-300 disabled:to-slate-300 disabled:shadow-none bg-gradient-to-r ${action === "refuser" || action === "annuler" || action === "refusPaiement" ? "from-red-600 to-red-500" : action === "infos" || action === "repondre" ? "from-purple-700 to-purple-500" : "from-emerald-600 to-emerald-500"}`}>
          {(() => { const I = enCours ? Loader2 : { refuser: X, refusPaiement: X, annuler: Ban, infos: Send, repondre: Send, payer: Wallet, acompte: Wallet }[action] || Check; return <I className={`w-5 h-5 ${enCours ? "animate-spin" : ""}`} />; })()}
          {{ valider: "Valider", validerPdr: "Valider", refuser: "Refuser", refusPaiement: "Refuser le paiement", payer: "Confirmer le paiement", acompte: "Enregistrer l'acompte", recuPaiement: "Enregistrer le reçu", justificatif: "Enregistrer la pièce", annuler: "Annuler la demande", infos: "Envoyer la demande", repondre: "Envoyer la réponse" }[action] || "Confirmer"}
        </button>
        <button onClick={onClose} disabled={!!enCours} className="px-4 py-3 rounded-2xl bg-white border border-slate-200 shadow-sm font-bold text-slate-700">Fermer</button>
      </div>
      {enCours && <p className="text-xs text-slate-600">{enCours}</p>}
    </Fenetre>
  );
}

/** Questions des valideurs et réponses du demandeur (v108) */
function EchangesInfos({ d, onZoom }) {
  const attente = infosEnAttente(d);
  return (
    <div className={`rounded-2xl border p-3 text-sm space-y-2 shadow-sm ${attente ? "border-purple-300 border-l-[5px] border-l-purple-500 bg-purple-50" : "border-slate-200 bg-white"}`}>
      <b className="text-purple-900 flex items-center gap-1.5"><MessageSquare className="w-4 h-4 shrink-0" />{attente ? "❓ En attente d’informations du demandeur — validation suspendue" : "Informations complémentaires"}</b>
      {d.infos.echanges.map((x, i) => (
        <div key={i} className={`rounded-2xl p-2.5 ${x.sorte === "question" ? "bg-white border border-purple-200 mr-6 rounded-tl-md" : "bg-emerald-50 border border-emerald-200 ml-6 rounded-tr-md"}`}>
          <div className="text-[11px] text-slate-500">{x.sorte === "question" ? "Question" : "Réponse"} de <b>{x.by?.nom || "—"}</b> · {formatDateHeure(x.at)}{x.etape ? ` · ${x.etape}` : ""}</div>
          {x.texte && <div className="whitespace-pre-wrap">{x.texte}</div>}
          {x.photos?.length > 0 && (
            <div className="flex flex-wrap gap-2 mt-1">
              {x.photos.map((p) => <button key={p.id || p.url} onClick={() => onZoom(p.url)}><img src={p.url} alt="" className="w-16 h-16 object-cover rounded-xl ring-1 ring-slate-200" /></button>)}
            </div>
          )}
        </div>
      ))}
    </div>
  );
}

/** Achat repris automatiquement du module Maintenance : qui l'a saisi, et la pièce jointe à la saisie */
function OrigineMaintenance({ o, onZoom }) {
  return (
    <div className="rounded-2xl border border-purple-200 border-l-[5px] border-l-purple-500 bg-purple-50 p-3 text-sm text-purple-950 space-y-1 shadow-sm">
      <b className="flex items-center gap-1.5"><Paperclip className="w-4 h-4" />Achat saisi dans le module Maintenance</b>
      <div>{o.typeNom} · saisi par <b>{o.maintenancier || "—"}</b>{o.saisieLe ? ` le ${formatDateHeure(o.saisieLe)}` : ""}</div>
      {(o.payePar || o.modeMaintenance) && <div>Payé par : {o.payePar || "—"}{o.modeMaintenance ? ` · ${o.modeMaintenance}` : ""}</div>}
      {o.ot && <div>Ordre de travail : {o.ot}</div>}
      {o.description && <div>« {o.description} »</div>}
      <div className="text-xs text-purple-800">
        La 1re étape (accord du responsable maintenance) se fait dans la Maintenance (Contrôle). Pour corriger ou supprimer cet achat,
        passer par la Maintenance : la demande suit tant que cet accord n’est pas donné.
      </div>
      {o.photo && (
        <button onClick={() => onZoom(o.photo)} className="mt-1 px-3 py-1.5 rounded-full bg-white border border-purple-200 text-xs font-bold text-purple-800">Voir la photo jointe à la saisie (facture, reçu ou devis)</button>
      )}
    </div>
  );
}
