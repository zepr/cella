/**
 * Metadata, validation, and human-readable descriptions for Cella rules.
 *
 * A Cella rule is a 6-character string:
 *   0: Neighborhood (cellules voisines prises en compte)
 *   1: Target cell  (type de cellule recherchée)
 *   2: Left operand (opérande gauche de la condition)
 *   3: Operator     (opérateur de comparaison)
 *   4: Right operand(opérande droite de la condition)
 *   5: Action       (action appliquée si la condition est vérifiée)
 */

export type RulePositionIndex = 0 | 1 | 2 | 3 | 4 | 5;

export interface RuleOption {
    code: string;
    shortLabel: string;
    description: string;
    category: string;
    /** Optional palette color index (1..8) or special visual hint */
    colorIndex?: number;
    /** Optional group of color indices for multi-color operands (N..S) */
    colorGroup?: Array<number>;
    /** Visual style tag for canvas illustration */
    visual?: 'neighbor' | 'empty' | 'filled' | 'any' | 'color' | 'notColor' | 'mark' | 'notMark' | 'number' | 'operator' | 'special';
    /** Mark index (1..4) when visual is 'mark' or 'notMark' */
    markIndex?: number;
}

export interface RulePositionMeta {
    index: RulePositionIndex;
    slotTitle: string;
    title: string;
    guide: string;
    categories: Array<{ id: string; label: string }>;
    options: Array<RuleOption>;
}

export interface RulePositionError {
    position: number;
    message: string;
}

export interface RuleValidationResult {
    valid: boolean;
    lengthError?: string;
    errors: Array<RulePositionError>;
    invalidPositions: Array<number>;
    summary: string;
}

const COLOR_LETTERS: Array<string> = ['A', 'B', 'C', 'D', 'E', 'F', 'G', 'H'];
const NOT_COLOR_LETTERS: Array<string> = ['a', 'b', 'c', 'd', 'e', 'f', 'g', 'h'];
const MARK_LETTERS: Array<string> = ['W', 'X', 'Y', 'Z'];
const NOT_MARK_LETTERS: Array<string> = ['w', 'x', 'y', 'z'];

function buildNeighborOptions(): Array<RuleOption> {
    return [
        { code: '0', shortLabel: '0 vois.', description: 'Aucun voisin observé (règle indépendante du voisinage)', category: 'all', visual: 'neighbor' },
        { code: '2', shortLabel: '2 vois.', description: '2 voisins horizontaux (gauche et droite)', category: 'all', visual: 'neighbor' },
        { code: '4', shortLabel: '4 vois.', description: '4 voisins orthogonaux (haut, bas, gauche, droite)', category: 'all', visual: 'neighbor' },
        { code: '8', shortLabel: '8 vois.', description: '8 voisins (orthogonaux + diagonales, voisinage de Moore)', category: 'all', visual: 'neighbor' }
    ];
}

function buildTargetOptions(): Array<RuleOption> {
    const options: Array<RuleOption> = [
        { code: 'V', shortLabel: 'Vide', description: 'Cellule vide (état 0)', category: 'base', visual: 'empty' },
        { code: 'P', shortLabel: 'Pleine', description: 'Toute cellule pleine (non vide, quelle que soit sa couleur)', category: 'base', visual: 'filled' },
        { code: 'T', shortLabel: 'Toute', description: 'Toute cellule (vide ou pleine, sans filtre)', category: 'base', visual: 'any' }
    ];

    COLOR_LETTERS.forEach((letter, idx) => {
        const c = idx + 1;
        options.push({
            code: letter,
            shortLabel: 'Coul. ' + letter,
            description: 'Cellule de couleur ' + letter + ' (couleur ' + c + ')',
            category: 'base',
            colorIndex: c,
            visual: 'color'
        });
    });

    NOT_COLOR_LETTERS.forEach((letter, idx) => {
        const c = idx + 1;
        options.push({
            code: letter,
            shortLabel: '≠ ' + COLOR_LETTERS[idx],
            description: 'Cellule pleine mais pas de couleur ' + COLOR_LETTERS[idx] + ' (≠ ' + c + ')',
            category: 'not',
            colorIndex: c,
            visual: 'notColor'
        });
    });

    MARK_LETTERS.forEach((letter, idx) => {
        const m = idx + 1;
        options.push({
            code: letter,
            shortLabel: 'Marq.' + m,
            description: 'Cellule portant le marqueur ' + m + ' (' + letter + ')',
            category: 'mark',
            markIndex: m,
            visual: 'mark'
        });
    });

    NOT_MARK_LETTERS.forEach((letter, idx) => {
        const m = idx + 1;
        options.push({
            code: letter,
            shortLabel: '¬M' + m,
            description: 'Cellule sans le marqueur ' + m + ' (' + letter + ')',
            category: 'mark',
            markIndex: m,
            visual: 'notMark'
        });
    });

    return options;
}

function buildOperandOptions(): Array<RuleOption> {
    const options: Array<RuleOption> = [];

    for (let n = 0; n <= 8; n++) {
        options.push({
            code: String(n),
            shortLabel: String(n),
            description: 'Constante numérique : ' + n,
            category: 'num',
            visual: 'number'
        });
    }

    options.push(
        { code: 'L', shortLabel: 'Pleins', description: 'Nombre de voisins pleins (non vides)', category: 'color', visual: 'filled' },
        { code: 'M', shortLabel: 'Vides', description: 'Nombre de voisins vides', category: 'color', visual: 'empty' }
    );

    COLOR_LETTERS.forEach((letter, idx) => {
        const c = idx + 1;
        options.push({
            code: letter,
            shortLabel: 'Nb ' + letter,
            description: 'Nombre de voisins de couleur ' + letter + ' (couleur ' + c + ')',
            category: 'color',
            colorIndex: c,
            visual: 'color'
        });
    });

    NOT_COLOR_LETTERS.forEach((letter, idx) => {
        const c = idx + 1;
        options.push({
            code: letter,
            shortLabel: 'Nb≠' + COLOR_LETTERS[idx],
            description: 'Nombre de voisins pleins de couleur autre que ' + COLOR_LETTERS[idx],
            category: 'not',
            colorIndex: c,
            visual: 'notColor'
        });
    });

    options.push(
        { code: 'I', shortLabel: 'Même', description: 'Nombre de voisins de la même couleur que la cellule cible', category: 'special', visual: 'special' },
        { code: 'J', shortLabel: 'Diff.', description: 'Nombre de voisins pleins d\'une couleur différente de la cible', category: 'special', visual: 'special' },
        { code: 'K', shortLabel: 'NbCoul', description: 'Nombre de couleurs distinctes présentes chez les voisins', category: 'special', visual: 'special' },
        { code: 'N', shortLabel: 'A+B', description: 'Nombre de voisins de couleur A ou B (1 ou 2)', category: 'special', colorGroup: [1, 2], visual: 'special' },
        { code: 'O', shortLabel: 'C+D', description: 'Nombre de voisins de couleur C ou D (3 ou 4)', category: 'special', colorGroup: [3, 4], visual: 'special' },
        { code: 'P', shortLabel: 'A+C', description: 'Nombre de voisins de couleur A ou C (1 ou 3)', category: 'special', colorGroup: [1, 3], visual: 'special' },
        { code: 'Q', shortLabel: 'B+C', description: 'Nombre de voisins de couleur B ou C (2 ou 3)', category: 'special', colorGroup: [2, 3], visual: 'special' },
        { code: 'R', shortLabel: 'A..C', description: 'Nombre de voisins de couleur A, B ou C (1 à 3)', category: 'special', colorGroup: [1, 2, 3], visual: 'special' },
        { code: 'S', shortLabel: 'A..D', description: 'Nombre de voisins de couleur A, B, C ou D (1 à 4)', category: 'special', colorGroup: [1, 2, 3, 4], visual: 'special' }
    );

    return options;
}

function buildOperatorOptions(): Array<RuleOption> {
    return [
        { code: '=', shortLabel: '=', description: 'Égal : opérande gauche = opérande droite', category: 'all', visual: 'operator' },
        { code: '!', shortLabel: '≠', description: 'Différent : opérande gauche ≠ opérande droite', category: 'all', visual: 'operator' },
        { code: '<', shortLabel: '<', description: 'Strictement inférieur : opérande gauche < opérande droite', category: 'all', visual: 'operator' },
        { code: '>', shortLabel: '>', description: 'Strictement supérieur : opérande gauche > opérande droite', category: 'all', visual: 'operator' },
        { code: 'M', shortLabel: 'mult.', description: 'Multiple de : opérande gauche divisible par opérande droite', category: 'all', visual: 'operator' },
        { code: 'N', shortLabel: '¬mult.', description: 'Non multiple de : reste non nul de gauche divisé par droite', category: 'all', visual: 'operator' }
    ];
}

function buildActionOptions(): Array<RuleOption> {
    const options: Array<RuleOption> = [
        { code: 'V', shortLabel: 'Vide', description: 'Effacer la cellule (devient vide)', category: 'color', visual: 'empty' },
        { code: 'P', shortLabel: 'Major.', description: 'Prendre la couleur majoritaire parmi les voisins', category: 'color', visual: 'special' },
        { code: 'R', shortLabel: 'Aléa.', description: 'Prendre une couleur aléatoire parmi les couleurs actives', category: 'color', visual: 'special' }
    ];

    COLOR_LETTERS.forEach((letter, idx) => {
        const c = idx + 1;
        options.push({
            code: letter,
            shortLabel: 'Coul. ' + letter,
            description: 'Attribuer la couleur ' + letter + ' (couleur ' + c + ')',
            category: 'color',
            colorIndex: c,
            visual: 'color'
        });
    });

    options.push(
        { code: 'I', shortLabel: '+1 max', description: 'Couleur suivante (plafonnée au nombre de couleurs)', category: 'cycle', visual: 'special' },
        { code: 'J', shortLabel: '-1 min', description: 'Couleur précédente (planchée à vide)', category: 'cycle', visual: 'special' },
        { code: 'K', shortLabel: 'Cyc +1', description: 'Couleur suivante en boucle (en incluant vide)', category: 'cycle', visual: 'special' },
        { code: 'L', shortLabel: 'Cyc -1', description: 'Couleur précédente en boucle (en incluant vide)', category: 'cycle', visual: 'special' },
        { code: 'M', shortLabel: 'Plein+1', description: 'Couleur pleine suivante en boucle (sans passer par vide)', category: 'cycle', visual: 'special' },
        { code: 'N', shortLabel: 'Plein-1', description: 'Couleur pleine précédente en boucle (sans passer par vide)', category: 'cycle', visual: 'special' },
        { code: 'O', shortLabel: 'Annul.', description: 'Annuler les changements précédents de ce tour', category: 'cycle', visual: 'special' }
    );

    MARK_LETTERS.forEach((letter, idx) => {
        const m = idx + 1;
        options.push({
            code: letter,
            shortLabel: '+Marq.' + m,
            description: 'Poser le marqueur ' + m + ' (' + letter + ') sur la cellule',
            category: 'mark',
            markIndex: m,
            visual: 'mark'
        });
    });

    NOT_MARK_LETTERS.forEach((letter, idx) => {
        const m = idx + 1;
        options.push({
            code: letter,
            shortLabel: '-Marq.' + m,
            description: 'Retirer le marqueur ' + m + ' (' + letter + ') de la cellule',
            category: 'mark',
            markIndex: m,
            visual: 'notMark'
        });
    });

    options.push({
        code: 'o',
        shortLabel: 'RAZ M.',
        description: 'Effacer tous les marqueurs de la cellule',
        category: 'mark',
        visual: 'special'
    });

    return options;
}

const OPERAND_CATEGORIES = [
    { id: 'num', label: '0-8' },
    { id: 'color', label: 'Couleurs' },
    { id: 'not', label: 'Sauf' },
    { id: 'special', label: 'Spéciaux' }
];

export const RULE_POSITIONS: Array<RulePositionMeta> = [
    {
        index: 0,
        slotTitle: '1.Vois.',
        title: '1. Voisinage',
        guide: 'Quelles cellules autour de la cible sont observées ?',
        categories: [{ id: 'all', label: 'Tous' }],
        options: buildNeighborOptions()
    },
    {
        index: 1,
        slotTitle: '2.Cible',
        title: '2. Cellule cible',
        guide: 'À quel type de cellule cette règle s\'applique-t-elle ?',
        categories: [
            { id: 'base', label: 'Base / Coul.' },
            { id: 'not', label: 'Sauf coul.' },
            { id: 'mark', label: 'Marqueurs' }
        ],
        options: buildTargetOptions()
    },
    {
        index: 2,
        slotTitle: '3.Op.1',
        title: '3. Opérande gauche',
        guide: 'Première valeur ou comptage de voisins à comparer :',
        categories: OPERAND_CATEGORIES,
        options: buildOperandOptions()
    },
    {
        index: 3,
        slotTitle: '4.Op.',
        title: '4. Opérateur',
        guide: 'Relation testée entre l\'opérande gauche et l\'opérande droite :',
        categories: [{ id: 'all', label: 'Tous' }],
        options: buildOperatorOptions()
    },
    {
        index: 4,
        slotTitle: '5.Op.2',
        title: '5. Opérande droite',
        guide: 'Seconde valeur ou comptage de référence de la condition :',
        categories: OPERAND_CATEGORIES,
        options: buildOperandOptions()
    },
    {
        index: 5,
        slotTitle: '6.Act.',
        title: '6. Action',
        guide: 'Transformation appliquée si la condition est réalisée :',
        categories: [
            { id: 'color', label: 'Couleur' },
            { id: 'cycle', label: 'Cycles / Autre' },
            { id: 'mark', label: 'Marqueurs' }
        ],
        options: buildActionOptions()
    }
];

export function getOptionForChar(position: number, ch: string): RuleOption | null {
    if (position < 0 || position >= RULE_POSITIONS.length || !ch || ch.length !== 1) {
        return null;
    }
    const opts = RULE_POSITIONS[position].options;
    for (let i = 0; i < opts.length; i++) {
        if (opts[i].code === ch) {
            return opts[i];
        }
    }
    return null;
}

export function validateRule(raw: string): RuleValidationResult {
    const errors: Array<RulePositionError> = [];
    const invalidPositions: Array<number> = [];
    let lengthError: string = null;

    if (raw == null) {
        raw = '';
    }

    if (raw.length !== 6) {
        lengthError = 'Longueur invalide (' + raw.length + '/6 caractères)';
    }

    for (let i = 0; i < 6; i++) {
        if (i >= raw.length) {
            invalidPositions.push(i);
            errors.push({
                position: i,
                message: RULE_POSITIONS[i].title + ' manquant'
            });
        } else {
            const opt = getOptionForChar(i, raw[i]);
            if (!opt) {
                invalidPositions.push(i);
                errors.push({
                    position: i,
                    message: RULE_POSITIONS[i].title + ' invalide : \'' + raw[i] + '\''
                });
            }
        }
    }

    const valid = lengthError == null && errors.length === 0;
    let summary: string;
    if (valid) {
        summary = describeRule(raw);
    } else if (errors.length > 0 && raw.length <= 6) {
        summary = errors[0].message + (errors.length > 1 ? ' (+' + (errors.length - 1) + ')' : '');
    } else {
        summary = lengthError;
    }

    return {
        valid,
        lengthError,
        errors,
        invalidPositions,
        summary
    };
}

export function describeRule(raw: string): string {
    if (!raw || raw.length !== 6) {
        return 'Règle invalide';
    }
    const o0 = getOptionForChar(0, raw[0]);
    const o1 = getOptionForChar(1, raw[1]);
    const o2 = getOptionForChar(2, raw[2]);
    const o3 = getOptionForChar(3, raw[3]);
    const o4 = getOptionForChar(4, raw[4]);
    const o5 = getOptionForChar(5, raw[5]);
    if (!o0 || !o1 || !o2 || !o3 || !o4 || !o5) {
        return 'Règle invalide';
    }
    return o0.shortLabel + ' · ' + o1.shortLabel + ' · ' + o2.shortLabel + ' ' + o3.shortLabel + ' ' + o4.shortLabel + ' → ' + o5.shortLabel;
}
