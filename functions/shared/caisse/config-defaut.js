// Configuration par défaut du module Caisse — reprise de Caisse_LS/seed-config.json.
// La configuration réelle est éditable (Paramètres) et stockée dans Firestore
// (caisse_config/config) ; ces valeurs servent de départ et de repli.

export const ROLES = {
  "DG": "Directrice Générale",
  "RAF": "Resp. administratif & financier",
  "TECH": "Resp. technique (maintenance)",
  "OPS": "Resp. opérations",
  "CAISSE": "Caisse / payeur",
  "SUP": "Superviseur / demandeur",
  "COURSIER": "Coursier",
  "N1": "Valideur N1 (transport et ration)",
  "HSE": "HSE (hygiène, sécurité, environnement)"
};

export const STATUTS = {
  "attente": "En attente de validation",
  "valide": "Validée",
  "refuse": "Refusée",
  "annule": "Annulée"
};

export const CONFIG_DEFAUT = {
  "fraisPct": 1,
  "dgPartout": true,
  "seuils": [
    {
      "nom": "Palier 1",
      "max": 50000,
      "mode": "un",
      "roles": [
        "RAF",
        "DG"
      ],
      "photo": false
    },
    {
      "nom": "Palier 2",
      "max": 300000,
      "mode": "tous",
      "roles": [
        "RAF",
        "DG"
      ],
      "photo": false
    },
    {
      "nom": "Palier 3",
      "max": null,
      "mode": "tous",
      "roles": [
        "RAF",
        "DG"
      ],
      "photo": true
    }
  ],
  "services": [
    {
      "nom": "Opération",
      "prealable": false,
      "role": "OPS"
    },
    {
      "nom": "Maintenance",
      "prealable": true,
      "role": "TECH"
    },
    {
      "nom": "HSE",
      "prealable": false,
      "role": "OPS"
    },
    {
      "nom": "Administration",
      "prealable": false,
      "role": "RAF"
    },
    {
      "nom": "Comptabilité",
      "prealable": false,
      "role": "RAF"
    }
  ],
  "types": [
    {
      "k": "ration",
      "nom": "Ration",
      "icon": "bowl",
      "service": "Opération",
      "poste": "Ration / restauration",
      "photo": true,
      "camion": false
    },
    {
      "k": "route",
      "nom": "Frais de route",
      "icon": "road",
      "service": "Opération",
      "poste": "Déplacement chauffeur",
      "photo": false,
      "camion": true
    },
    {
      "k": "carburant",
      "nom": "Carburant",
      "icon": "fuel",
      "service": "Opération",
      "poste": "Carburant",
      "photo": true,
      "camion": true
    },
    {
      "k": "transport",
      "nom": "Transport personnel",
      "icon": "bus",
      "service": "Opération",
      "poste": "Déplacement chauffeur",
      "photo": false,
      "camion": false
    },
    {
      "k": "pieces",
      "nom": "Pièces & réparation",
      "icon": "wrench",
      "service": "Maintenance",
      "poste": "Maintenance Corrective",
      "photo": true,
      "camion": true
    },
    {
      "k": "pneu",
      "nom": "Pneu / dépannage",
      "icon": "tire",
      "service": "Maintenance",
      "poste": "Pneumatique",
      "photo": false,
      "camion": true
    },
    {
      "k": "mo",
      "nom": "Main d’œuvre",
      "icon": "worker",
      "service": "Maintenance",
      "poste": "Ouvrier journalier",
      "photo": false,
      "camion": false
    },
    {
      "k": "mission",
      "nom": "Mission / hôtel",
      "icon": "bed",
      "service": "Opération",
      "poste": "Frais de mission",
      "photo": false,
      "camion": false
    },
    {
      "k": "loyer",
      "nom": "Loyer / logement",
      "icon": "home",
      "service": "Administration",
      "poste": "Loyer",
      "photo": true,
      "camion": false
    },
    {
      "k": "admin",
      "nom": "Administratif",
      "icon": "doc",
      "service": "Administration",
      "poste": "Divers administratifs",
      "photo": false,
      "camion": false
    },
    {
      "k": "fourn",
      "nom": "Fournitures",
      "icon": "broom",
      "service": "Opération",
      "poste": "Divers administratifs",
      "photo": false,
      "camion": false
    },
    {
      "k": "salaire",
      "nom": "Salaire",
      "icon": "salaire",
      "service": "Administration",
      "poste": "Salaires",
      "photo": false,
      "camion": false,
      "circuit": [
        {
          "role": "RAF"
        },
        {
          "role": "DG"
        }
      ]
    },
    {
      "k": "heures_sup",
      "nom": "Heures supplémentaires",
      "icon": "heures",
      "service": "Administration",
      "poste": "Heures supplémentaires",
      "photo": false,
      "camion": false
    },
    {
      "k": "repas",
      "nom": "Repas entreprise",
      "icon": "repas",
      "service": "Administration",
      "poste": "Repas entreprise",
      "photo": false,
      "camion": false
    },
    {
      "k": "avance",
      "nom": "Prêt / avance sur salaire",
      "icon": "avance",
      "service": "Administration",
      "poste": "Avances sur salaire",
      "photo": false,
      "camion": false
    },
    {
      "k": "sante",
      "nom": "Santé",
      "icon": "sante",
      "service": "Administration",
      "poste": "Santé",
      "photo": false,
      "camion": false
    },
    {
      "k": "transport_admin",
      "nom": "Transport / Ration – Personnel administratif",
      "icon": "bus",
      "service": "Administration",
      "poste": "Transport / ration du personnel administratif",
      "photo": false,
      "camion": false
    },
    {
      "k": "prestation",
      "nom": "Prestation de service",
      "icon": "prestation",
      "service": "Maintenance",
      "poste": "Prestation de service",
      "photo": false,
      "camion": false
    },
    {
      "k": "autre",
      "nom": "Autre",
      "icon": "dots",
      "service": "Opération",
      "poste": "Divers",
      "photo": false,
      "camion": false
    }
  ],
  "sites": [
    "Siège LS",
    "Abidjan",
    "Tongon",
    "Tengréla",
    "PFO Grand-Béréby",
    "Nassian",
    "Hiré",
    "Olodio",
    "Gabiadji",
    "PFO Soubré",
    "Tongon Machine",
    "Keda Ceramic",
    "CIAPOL",
    "CIMPOR",
    "EPC",
    "Kasséré-Tongon",
    "Toupah",
    "CIM Ivoire",
    "Fonondara/Boundiali",
    "Hors site",
    "Korhogo"
  ],
  "destinatairesRepetition": [
    "ANOMAN ASSEMIEN BORIS DIDIER",
    "DJIROBO ALEXANDRA",
    "ANKRA KOMET YVES EMMANUEL",
    "ASSERO MARTIN"
  ],
  "postesRation": [
    "Superviseur",
    "Maintenancier",
    "Chauffeur"
  ],
  "postesHse": [
    "EPI / équipements de protection",
    "Visites médicales / aptitude",
    "Formation & sensibilisation sécurité",
    "Matériel sécurité (extincteurs, trousses, signalisation)",
    "Audits & certifications HSE",
    "Divers HSE",
    "Logement / hébergement",
    "Heures supplémentaires / primes",
    "Per diem / déplacement",
    "Frais de mission"
  ],
  "modes": [
    "Mobile money (Wave)",
    "Espèces",
    "Virement bancaire",
    "Chèque"
  ],
  "equipe": [],
  "modeles": [
    "HOWO A7 420",
    "HOWO 371",
    "HOWO benne 12 roues",
    "Porte-char",
    "Citerne",
    "Toyota Hilux",
    "Pelle",
    "Chargeuse",
    "Niveleuse",
    "Bulldozer"
  ],
  "catalogue": [
    {
      "fam": "Filtration",
      "pieces": [
        "Filtre à huile",
        "Filtre à gasoil",
        "Filtre décanteur (séparateur)",
        "Filtre à air primaire",
        "Filtre à air secondaire",
        "Filtre hydraulique",
        "Filtre de climatisation",
        "Filtre dessiccateur (air)"
      ]
    },
    {
      "fam": "Lubrifiants et fluides",
      "pieces": [
        "Huile moteur",
        "Huile de boîte",
        "Huile de pont",
        "Huile hydraulique",
        "Graisse",
        "Liquide de refroidissement",
        "Liquide de frein"
      ]
    },
    {
      "fam": "Moteur",
      "pieces": [
        "Injecteur",
        "Pompe d’injection",
        "Pompe à eau",
        "Turbo",
        "Courroie",
        "Joint de culasse",
        "Démarreur",
        "Alternateur",
        "Radiateur",
        "Durite",
        "Support moteur"
      ]
    },
    {
      "fam": "Embrayage et boîte",
      "pieces": [
        "Disque d’embrayage",
        "Plateau d’embrayage",
        "Butée",
        "Émetteur d’embrayage",
        "Récepteur d’embrayage",
        "Boxeur (servo d’embrayage)",
        "Câble / tringlerie de vitesses"
      ]
    },
    {
      "fam": "Transmission et pont",
      "pieces": [
        "Cardan",
        "Croisillon",
        "Roulement de roue",
        "Moyeu",
        "Différentiel",
        "Demi-arbre",
        "Joint spi"
      ]
    },
    {
      "fam": "Freinage",
      "pieces": [
        "Garnitures de frein",
        "Tambour",
        "Vase / cylindre de frein",
        "Valve relais",
        "Flexible de frein",
        "Régleur (levier)",
        "Compresseur d’air"
      ]
    },
    {
      "fam": "Suspension et direction",
      "pieces": [
        "Lame de ressort",
        "Jumelle",
        "Amortisseur",
        "Coussin d’air",
        "Rotule",
        "Barre de direction",
        "Pompe de direction",
        "Silentbloc"
      ]
    },
    {
      "fam": "Électricité",
      "pieces": [
        "Batterie",
        "Feu arrière",
        "Phare",
        "Ampoule",
        "Relais / fusible",
        "Faisceau",
        "Capteur",
        "Avertisseur"
      ]
    },
    {
      "fam": "Climatisation",
      "pieces": [
        "Compresseur de climatisation",
        "Condenseur",
        "Évaporateur",
        "Recharge de gaz",
        "Courroie de climatisation"
      ]
    },
    {
      "fam": "Hydraulique et benne",
      "pieces": [
        "Vérin",
        "Pompe hydraulique",
        "Prise de force (PTO)",
        "Flexible hydraulique",
        "Distributeur"
      ]
    },
    {
      "fam": "Pneumatique",
      "pieces": [
        "Pneu neuf",
        "Pneu occasion",
        "Chambre à air",
        "Flap",
        "Jante",
        "Valve",
        "Réparation (collage)"
      ]
    },
    {
      "fam": "Carrosserie et cabine",
      "pieces": [
        "Pare-brise",
        "Rétroviseur",
        "Pare-chocs",
        "Bâche",
        "Siège",
        "Serrure",
        "Tôlerie / soudure"
      ]
    },
    {
      "fam": "Autre",
      "pieces": []
    }
  ],
  "depot": "Stock Abidjan",
  "pneuDims": [
    "315/80 R22.5",
    "295/80 R22.5",
    "385/65 R22.5",
    "275/70 R22.5",
    "12.00 R20",
    "11.00 R20",
    "14.00 R24",
    "17.5 R25",
    "20.5 R25",
    "23.5 R25",
    "29.5 R25",
    "265/65 R17"
  ],
  "pneuMarques": [
    "Westlake",
    "Greforce",
    "Double Coin",
    "Michelin",
    "Bridgestone",
    "Triangle",
    "Linglong",
    "Aeolus",
    "Goodyear"
  ]
};

export const CONSTANTES = {
  "positionsPiece": [
    "Avant gauche",
    "Avant droit",
    "Arrière gauche",
    "Arrière droit",
    "Autre (à préciser)",
    "Sans objet"
  ],
  "qualites": [
    "Origine constructeur",
    "Adaptable",
    "Reconditionné",
    "Occasion"
  ],
  "causesRemplacement": [
    "Usure normale",
    "Casse / panne",
    "Accident",
    "Entretien préventif",
    "Vol / perte"
  ],
  "libellePhotoAncienneePiece": "Ancienne pièce / référence",
  "statutsPneu": {
    "stock": "En stock",
    "site": "Sur site",
    "monte": "Monté",
    "reforme": "Réformé"
  },
  "positionsPneu": [
    "Avant gauche",
    "Avant droit",
    "Essieu 2 G ext",
    "Essieu 2 G int",
    "Essieu 2 D int",
    "Essieu 2 D ext",
    "Essieu 3 G ext",
    "Essieu 3 G int",
    "Essieu 3 D int",
    "Essieu 3 D ext",
    "Essieu 4 G ext",
    "Essieu 4 G int",
    "Essieu 4 D int",
    "Essieu 4 D ext",
    "Remorque",
    "Roue de secours"
  ],
  "motifsReforme": [
    "Usé",
    "Éclaté / déchiré",
    "Coupure flanc",
    "Perdu / volé",
    "Autre"
  ]
};
