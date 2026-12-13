import Zepr = require('zepr.ts');

import { GridSprite } from './view';
import {
    RULE_POSITIONS,
    RuleOption,
    RulePositionIndex,
    RuleValidationResult,
    getOptionForChar,
    validateRule
} from './ruleMeta';

export interface RulesConfig {
    rules: Array<string>;
    colors: number;
}

type EditorMode = 'guided' | 'expert';

interface HitZone {
    x: number;
    y: number;
    w: number;
    h: number;
    onClick: (localX: number, localY: number) => void;
}

const COLOR_PRIMARY = '#53777a';
const COLOR_DARK = '#542437';
const COLOR_ERROR = '#c02942';
const COLOR_ERROR_BG = '#fdf0f2';
const COLOR_SOFT_BG = '#f2f6f6';
const COLOR_ACTIVE_BG = '#e4eeee';
const COLOR_BORDER_LIGHT = '#c8d6d7';
const COLOR_MUTED = '#7a9496';
const COLOR_ACCENT = '#ecd078';

const RULES_PER_PAGE = 5;
const DEFAULT_NEW_RULE = '8VL=3A';
const MAX_EXPERT_LENGTH = 16;

const EXPERT_HINTS: Array<string> = [
    'Attendu : 0, 2, 4 ou 8',
    'Attendu : V, P, T, A-H, a-h, W-Z, w-z',
    'Attendu : 0-8, L, M, A-H, a-h, I-K, N-S',
    'Attendu : =, !, <, >, M, N',
    'Attendu : 0-8, L, M, A-H, a-h, I-K, N-S',
    'Attendu : V, P, R, A-H, I-O, o, W-Z, w-z'
];

/**
 * Full-canvas (512x512) interactive view sprite for the rule editor.
 * Renders offscreen when dirty and maintains hit zones strictly synchronized with drawn elements.
 */
class RuleEditorCanvas extends Zepr.RawSprite<Zepr.Rectangle> {

    private offCanvas: HTMLCanvasElement;
    private offCtx: CanvasRenderingContext2D;
    private hitZones: Array<HitZone> = [];
    private dirty: boolean = true;

    constructor(private owner: RuleEditorScreen) {
        super(new Zepr.Rectangle(256, 256, 512, 512), 0);
        this.offCanvas = document.createElement<'canvas'>('canvas');
        this.offCanvas.width = 512;
        this.offCanvas.height = 512;
        this.offCtx = this.offCanvas.getContext('2d');
    }

    public markDirty(): void {
        this.dirty = true;
    }

    public handleClick(point: Zepr.Point): void {
        // Iterate from last registered (topmost) to first
        for (let i = this.hitZones.length - 1; i >= 0; i--) {
            const z = this.hitZones[i];
            if (point.x >= z.x && point.x <= z.x + z.w && point.y >= z.y && point.y <= z.y + z.h) {
                z.onClick(point.x - z.x, point.y - z.y);
                return;
            }
        }
    }

    public render(context: CanvasRenderingContext2D): void {
        if (this.dirty) {
            this.repaint();
            this.dirty = false;
        }
        context.drawImage(this.offCanvas, 0, 0);
    }

    private registerHit(x: number, y: number, w: number, h: number, onClick: (lx: number, ly: number) => void): void {
        this.hitZones.push({ x, y, w, h, onClick });
    }

    private repaint(): void {
        const ctx = this.offCtx;
        this.hitZones = [];

        // Clear background
        ctx.fillStyle = '#ffffff';
        ctx.fillRect(0, 0, 512, 512);

        this.drawHeader(ctx);
        this.drawRuleList(ctx);
        this.drawModeBar(ctx);

        if (this.owner.getRules().length === 0) {
            this.drawEmptyState(ctx);
        } else if (this.owner.getMode() === 'guided') {
            this.drawRuleSlots(ctx);
            this.drawGuidedPanel(ctx);
            this.drawSummaryBanner(ctx);
        } else {
            this.drawExpertPanel(ctx);
            this.drawSummaryBanner(ctx);
        }

        this.drawFooter(ctx);
    }

    // -------------------------------------------------------------------------
    // Header & Color Count Selector
    // -------------------------------------------------------------------------

    private drawHeader(ctx: CanvasRenderingContext2D): void {
        // Accent bar matching the 5th menu icon color
        ctx.fillStyle = COLOR_ACCENT;
        ctx.fillRect(12, 10, 5, 18);

        // Title
        ctx.fillStyle = COLOR_PRIMARY;
        ctx.font = 'bold 14px Arial';
        ctx.textAlign = 'left';
        ctx.textBaseline = 'middle';
        ctx.fillText('>>> REGLES <<<', 22, 19);

        // Color selector: "Couleurs: [-] [N + dots] [+]"
        const colors = this.owner.getColors();
        ctx.fillStyle = COLOR_PRIMARY;
        ctx.font = '12px Arial';
        ctx.textAlign = 'right';
        ctx.fillText('Couleurs :', 290, 19);

        this.drawButton(ctx, 294, 9, 20, 20, '-', false, colors <= 1, () => {
            this.owner.changeColors(-1);
        });

        // Color count + 8 mini swatches
        this.strokeCrispRect(ctx, 316, 9, 104, 20, COLOR_BORDER_LIGHT);
        ctx.fillStyle = COLOR_PRIMARY;
        ctx.font = 'bold 12px Arial';
        ctx.textAlign = 'center';
        ctx.fillText(String(colors), 328, 19);

        for (let c = 1; c <= 8; c++) {
            const sx = 339 + (c - 1) * 10;
            const sy = 15;
            if (c <= colors) {
                ctx.fillStyle = GridSprite.COLORS[c];
                ctx.fillRect(sx, sy, 8, 8);
            } else {
                this.strokeCrispRect(ctx, sx, sy, 8, 8, '#d8e0e0');
            }
        }

        this.drawButton(ctx, 422, 9, 20, 20, '+', false, colors >= 8, () => {
            this.owner.changeColors(1);
        });

        // Abort button [X]
        this.drawButton(ctx, 464, 9, 36, 20, 'X', false, false, () => {
            this.owner.cancel();
        });
    }

    // -------------------------------------------------------------------------
    // Rules List & Management Controls
    // -------------------------------------------------------------------------

    private drawRuleList(ctx: CanvasRenderingContext2D): void {
        const listX = 12;
        const listY = 36;
        const listW = 446;
        const listH = 108;

        ctx.fillStyle = '#ffffff';
        ctx.fillRect(listX, listY, listW, listH);
        this.strokeCrispRect(ctx, listX, listY, listW, listH, COLOR_PRIMARY);

        const rules = this.owner.getRules();
        const selectedIdx = this.owner.getSelectedRuleIndex();
        const page = this.owner.getListPage();
        const totalPages = Math.max(1, Math.ceil(rules.length / RULES_PER_PAGE));
        const startIdx = page * RULES_PER_PAGE;

        if (rules.length === 0) {
            ctx.fillStyle = COLOR_MUTED;
            ctx.font = '12px Arial';
            ctx.textAlign = 'center';
            ctx.textBaseline = 'middle';
            ctx.fillText('Aucune règle — cliquez sur [+] pour en ajouter une', listX + listW / 2, listY + listH / 2);
        } else {
            const rowH = 21;
            for (let row = 0; row < RULES_PER_PAGE; row++) {
                const idx = startIdx + row;
                if (idx >= rules.length) break;

                const ry = listY + 1 + row * rowH;
                const raw = rules[idx];
                const validation = validateRule(raw);
                const isSelected = idx === selectedIdx;

                if (isSelected) {
                    ctx.fillStyle = validation.valid ? COLOR_PRIMARY : COLOR_ERROR;
                    ctx.fillRect(listX + 1, ry, listW - 2, rowH);
                } else if (!validation.valid) {
                    ctx.fillStyle = COLOR_ERROR_BG;
                    ctx.fillRect(listX + 1, ry, listW - 2, rowH);
                }

                // Subtle divider between rows
                if (row > 0 && !isSelected) {
                    ctx.fillStyle = '#edf2f2';
                    ctx.fillRect(listX + 1, ry, listW - 2, 1);
                }

                const textColor = isSelected ? '#ffffff' : (validation.valid ? COLOR_PRIMARY : COLOR_ERROR);
                const midY = ry + rowH / 2 + 0.5;

                // Rule number
                ctx.fillStyle = isSelected ? '#ffffff' : (validation.valid ? COLOR_MUTED : COLOR_ERROR);
                ctx.font = '11px Arial';
                ctx.textAlign = 'left';
                ctx.textBaseline = 'middle';
                ctx.fillText('#' + (idx + 1), listX + 6, midY);

                // Rule raw code
                ctx.fillStyle = textColor;
                ctx.font = 'bold 12px monospace';
                const displayCode = raw.length === 0 ? '(vide)' : (raw.length > 8 ? raw.substring(0, 7) + '…' : raw);
                ctx.fillText(displayCode, listX + 34, midY);

                // Status / summary
                ctx.font = validation.valid ? '11px Arial' : 'bold 11px Arial';
                const desc = validation.valid ? validation.summary : '[!] ' + validation.summary;
                ctx.fillText(this.truncateText(ctx, desc, listW - 116), listX + 108, midY);

                const targetIdx = idx;
                this.registerHit(listX + 1, ry, listW - 2, rowH, () => {
                    this.owner.selectRule(targetIdx);
                });
            }
        }

        // Right action buttons
        const btnX = 464;
        const btnW = 36;
        const hasSelection = rules.length > 0 && selectedIdx >= 0;

        this.drawButton(ctx, btnX, 36, btnW, 20, '+', false, false, () => {
            this.owner.addRule();
        });
        this.drawButton(ctx, btnX, 58, btnW, 20, '-', false, !hasSelection, () => {
            this.owner.deleteSelectedRule();
        });
        this.drawButton(ctx, btnX, 80, btnW, 20, '▲', false, !hasSelection || selectedIdx <= 0, () => {
            this.owner.moveSelectedRule(-1);
        });
        this.drawButton(ctx, btnX, 102, btnW, 20, '▼', false, !hasSelection || selectedIdx >= rules.length - 1, () => {
            this.owner.moveSelectedRule(1);
        });

        // Pagination controls
        if (totalPages > 1) {
            this.drawButton(ctx, btnX, 124, 17, 20, '<', false, page <= 0, () => {
                this.owner.changePage(-1);
            });
            this.drawButton(ctx, btnX + 19, 124, 17, 20, '>', false, page >= totalPages - 1, () => {
                this.owner.changePage(1);
            });
        } else {
            this.strokeCrispRect(ctx, btnX, 124, btnW, 20, COLOR_BORDER_LIGHT);
            ctx.fillStyle = COLOR_MUTED;
            ctx.font = '10px Arial';
            ctx.textAlign = 'center';
            ctx.textBaseline = 'middle';
            ctx.fillText((page + 1) + '/' + totalPages, btnX + btnW / 2, 134);
        }
    }

    // -------------------------------------------------------------------------
    // Editor Mode Bar
    // -------------------------------------------------------------------------

    private drawModeBar(ctx: CanvasRenderingContext2D): void {
        const y = 152;
        const rules = this.owner.getRules();
        const selectedIdx = this.owner.getSelectedRuleIndex();

        ctx.textAlign = 'left';
        ctx.textBaseline = 'middle';

        if (rules.length > 0 && selectedIdx >= 0) {
            const raw = rules[selectedIdx];
            const validation = validateRule(raw);

            ctx.fillStyle = COLOR_PRIMARY;
            ctx.font = 'bold 13px Arial';
            ctx.fillText('Règle #' + (selectedIdx + 1), 12, y + 11);

            // Status pill
            const pillX = 82;
            const pillW = validation.valid ? 64 : 78;
            ctx.fillStyle = validation.valid ? COLOR_SOFT_BG : COLOR_ERROR_BG;
            ctx.fillRect(pillX, y + 2, pillW, 18);
            this.strokeCrispRect(ctx, pillX, y + 2, pillW, 18, validation.valid ? COLOR_PRIMARY : COLOR_ERROR);
            ctx.fillStyle = validation.valid ? COLOR_PRIMARY : COLOR_ERROR;
            ctx.font = 'bold 11px Arial';
            ctx.textAlign = 'center';
            ctx.fillText(validation.valid ? '✓ Valide' : '! Invalide', pillX + pillW / 2, y + 11);

            // Pagination indicator if multiple pages
            const totalPages = Math.max(1, Math.ceil(rules.length / RULES_PER_PAGE));
            if (totalPages > 1) {
                ctx.fillStyle = COLOR_MUTED;
                ctx.font = '11px Arial';
                ctx.textAlign = 'left';
                ctx.fillText('Page ' + (this.owner.getListPage() + 1) + '/' + totalPages, 172, y + 11);
            }
        } else {
            ctx.fillStyle = COLOR_MUTED;
            ctx.font = 'bold 13px Arial';
            ctx.fillText('Éditeur', 12, y + 11);
        }

        // Mode toggle buttons
        const mode = this.owner.getMode();
        this.drawButton(ctx, 344, y, 76, 22, 'Guidé', mode === 'guided', false, () => {
            this.owner.setMode('guided');
        });
        this.drawButton(ctx, 424, y, 76, 22, 'Expert', mode === 'expert', false, () => {
            this.owner.setMode('expert');
        });
    }

    // -------------------------------------------------------------------------
    // Empty State
    // -------------------------------------------------------------------------

    private drawEmptyState(ctx: CanvasRenderingContext2D): void {
        this.strokeCrispRect(ctx, 12, 184, 488, 272, COLOR_BORDER_LIGHT);
        ctx.fillStyle = COLOR_MUTED;
        ctx.font = '13px Arial';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText('Aucune règle définie dans cet automate.', 256, 296);

        this.drawButton(ctx, 176, 316, 160, 28, '+ Ajouter une règle', true, false, () => {
            this.owner.addRule();
        });
    }

    // -------------------------------------------------------------------------
    // Guided Mode: 6 Slots
    // -------------------------------------------------------------------------

    private drawRuleSlots(ctx: CanvasRenderingContext2D): void {
        const raw = this.owner.getCurrentRule();
        const validation = validateRule(raw);
        const activeSlot = this.owner.getActiveSlot();
        const slotW = 78;
        const slotH = 58;
        const gap = 4;
        const startX = 12;
        const y = 182;

        for (let i = 0; i < 6; i++) {
            const x = startX + i * (slotW + gap);
            const posMeta = RULE_POSITIONS[i];
            const ch = i < raw.length ? raw[i] : '';
            const opt = getOptionForChar(i, ch);
            const isInvalid = validation.invalidPositions.indexOf(i) !== -1;
            const isActive = i === activeSlot;

            // Card background
            if (isInvalid) {
                ctx.fillStyle = isActive ? '#fae2e6' : COLOR_ERROR_BG;
            } else {
                ctx.fillStyle = isActive ? COLOR_ACTIVE_BG : '#ffffff';
            }
            ctx.fillRect(x, y, slotW, slotH);

            // Top title strip
            const stripColor = isInvalid ? COLOR_ERROR : (isActive ? COLOR_PRIMARY : COLOR_SOFT_BG);
            ctx.fillStyle = stripColor;
            ctx.fillRect(x, y, slotW, 15);

            ctx.fillStyle = (isInvalid || isActive) ? '#ffffff' : COLOR_PRIMARY;
            ctx.font = 'bold 10px Arial';
            ctx.textAlign = 'center';
            ctx.textBaseline = 'middle';
            ctx.fillText(posMeta.slotTitle, x + slotW / 2, y + 8);

            // Character + micro-illustration
            const charColor = isInvalid ? COLOR_ERROR : COLOR_DARK;
            ctx.fillStyle = charColor;
            ctx.font = 'bold 18px monospace';
            ctx.textAlign = 'left';
            ctx.textBaseline = 'middle';
            const displayChar = ch ? ch : '_';

            if (opt) {
                ctx.fillText(displayChar, x + 12, y + 30);
                this.drawOptionIcon(ctx, i as RulePositionIndex, opt, x + 46, y + 20, 20);
            } else {
                ctx.textAlign = 'center';
                ctx.fillText(displayChar, x + slotW / 2, y + 30);
            }

            // Bottom short label
            ctx.fillStyle = isInvalid ? COLOR_ERROR : COLOR_PRIMARY;
            ctx.font = '10px Arial';
            ctx.textAlign = 'center';
            ctx.textBaseline = 'middle';
            const subLabel = opt ? opt.shortLabel : (ch ? 'Invalide' : 'Manquant');
            ctx.fillText(this.truncateText(ctx, subLabel, slotW - 6), x + slotW / 2, y + 50);

            // Border
            const borderColor = isInvalid ? COLOR_ERROR : (isActive ? COLOR_PRIMARY : COLOR_BORDER_LIGHT);
            this.strokeCrispRect(ctx, x, y, slotW, slotH, borderColor, isActive || isInvalid ? 2 : 1);

            const slotIdx = i as RulePositionIndex;
            this.registerHit(x, y, slotW, slotH, () => {
                this.owner.selectSlot(slotIdx);
            });
        }
    }

    // -------------------------------------------------------------------------
    // Guided Mode: Help & Illustrated Selector Panel
    // -------------------------------------------------------------------------

    private drawGuidedPanel(ctx: CanvasRenderingContext2D): void {
        const px = 12;
        const py = 246;
        const pw = 488;
        const ph = 172;

        ctx.fillStyle = '#ffffff';
        ctx.fillRect(px, py, pw, ph);

        const activeSlot = this.owner.getActiveSlot();
        const posMeta = RULE_POSITIONS[activeSlot];
        const raw = this.owner.getCurrentRule();
        const currentChar = activeSlot < raw.length ? raw[activeSlot] : '';
        const currentOpt = getOptionForChar(activeSlot, currentChar);

        // Panel header bar
        ctx.fillStyle = COLOR_SOFT_BG;
        ctx.fillRect(px, py, pw, 40);

        ctx.fillStyle = COLOR_PRIMARY;
        ctx.font = 'bold 12px Arial';
        ctx.textAlign = 'left';
        ctx.textBaseline = 'middle';
        ctx.fillText(posMeta.title, px + 8, py + 12);

        // Guide sentence
        ctx.fillStyle = COLOR_DARK;
        ctx.font = '11px Arial';
        ctx.fillText(this.truncateText(ctx, posMeta.guide, pw - 16), px + 8, py + 29);

        // Category sub-tabs (top-right of panel header)
        const activeCat = this.owner.getActiveCategory();
        if (posMeta.categories.length > 1) {
            let tabX = px + pw - 6;
            ctx.font = '10px Arial';
            for (let i = posMeta.categories.length - 1; i >= 0; i--) {
                const cat = posMeta.categories[i];
                const tabW = Math.max(46, Math.ceil(ctx.measureText(cat.label).width) + 14);
                tabX -= tabW;
                const isSelected = cat.id === activeCat;
                this.drawButton(ctx, tabX, py + 3, tabW, 18, cat.label, isSelected, false, () => {
                    this.owner.selectCategory(cat.id);
                }, 10);
                tabX -= 4;
            }
        }

        // Divider under header
        ctx.fillStyle = COLOR_BORDER_LIGHT;
        ctx.fillRect(px, py + 40, pw, 1);

        // Filtered options for active category
        const options = posMeta.options.filter(o => o.category === activeCat);
        this.drawOptionGrid(ctx, activeSlot, options, currentChar, px + 8, py + 45, pw - 16, 100);

        // Panel footer: detailed description of selected character
        const footY = py + ph - 25;
        ctx.fillStyle = currentOpt ? COLOR_SOFT_BG : COLOR_ERROR_BG;
        ctx.fillRect(px, footY, pw, 25);
        ctx.fillStyle = COLOR_BORDER_LIGHT;
        ctx.fillRect(px, footY, pw, 1);

        ctx.fillStyle = currentOpt ? COLOR_PRIMARY : COLOR_ERROR;
        ctx.font = currentOpt ? '11px Arial' : 'bold 11px Arial';
        ctx.textAlign = 'left';
        ctx.textBaseline = 'middle';
        const footerText = currentOpt
            ? '[' + currentOpt.code + '] ' + currentOpt.description
            : (currentChar
                ? 'Caractère \'' + currentChar + '\' invalide ici — choisissez une option ci-dessus'
                : 'Position manquante — choisissez une option ci-dessus');
        ctx.fillText(this.truncateText(ctx, footerText, pw - 16), px + 8, footY + 13);

        // Outer border
        this.strokeCrispRect(ctx, px, py, pw, ph, COLOR_PRIMARY);
    }

    private drawOptionGrid(
        ctx: CanvasRenderingContext2D,
        slot: RulePositionIndex,
        options: Array<RuleOption>,
        selectedChar: string,
        x: number,
        y: number,
        w: number,
        h: number
    ): void {
        if (slot === 0) {
            // 4 large illustrated neighborhood cards
            const gap = 8;
            const cardW = Math.floor((w - gap * 3) / 4);
            const cardH = h - 4;
            for (let i = 0; i < options.length; i++) {
                const opt = options[i];
                const cx = x + i * (cardW + gap);
                const cy = y + 2;
                const isSel = opt.code === selectedChar;

                ctx.fillStyle = isSel ? COLOR_PRIMARY : '#ffffff';
                ctx.fillRect(cx, cy, cardW, cardH);
                this.strokeCrispRect(ctx, cx, cy, cardW, cardH, isSel ? COLOR_PRIMARY : COLOR_BORDER_LIGHT, isSel ? 2 : 1);

                // 3x3 neighborhood illustration
                this.drawNeighborGrid(ctx, opt.code, cx + Math.floor((cardW - 42) / 2), cy + 8, 42, isSel);

                // Code & label
                ctx.fillStyle = isSel ? '#ffffff' : COLOR_DARK;
                ctx.font = 'bold 12px monospace';
                ctx.textAlign = 'center';
                ctx.textBaseline = 'middle';
                ctx.fillText(opt.code, cx + cardW / 2, cy + 63);

                ctx.fillStyle = isSel ? '#ffffff' : COLOR_PRIMARY;
                ctx.font = '11px Arial';
                const names: { [k: string]: string } = { '0': 'Aucun', '2': 'Horizontal', '4': 'Orthogonal', '8': 'Complet (8)' };
                ctx.fillText(names[opt.code] || opt.shortLabel, cx + cardW / 2, cy + 81);

                this.registerHit(cx, cy, cardW, cardH, () => {
                    this.owner.setSlotChar(slot, opt.code);
                });
            }
            return;
        }

        if (slot === 3) {
            // 6 operator cards in 3x2 grid
            const cols = 3;
            const rows = 2;
            const gap = 6;
            const cardW = Math.floor((w - gap * (cols - 1)) / cols);
            const cardH = Math.floor((h - gap * (rows - 1)) / rows);
            const formulas: { [k: string]: string } = {
                '=': 'op1 = op2',
                '!': 'op1 ≠ op2',
                '<': 'op1 < op2',
                '>': 'op1 > op2',
                'M': 'op1 % op2 = 0',
                'N': 'op1 % op2 ≠ 0'
            };
            const titles: { [k: string]: string } = {
                '=': 'Égal',
                '!': 'Différent',
                '<': 'Inférieur',
                '>': 'Supérieur',
                'M': 'Multiple de',
                'N': 'Non multiple'
            };

            for (let i = 0; i < options.length; i++) {
                const opt = options[i];
                const col = i % cols;
                const row = Math.floor(i / cols);
                const cx = x + col * (cardW + gap);
                const cy = y + row * (cardH + gap);
                const isSel = opt.code === selectedChar;

                ctx.fillStyle = isSel ? COLOR_PRIMARY : '#ffffff';
                ctx.fillRect(cx, cy, cardW, cardH);
                this.strokeCrispRect(ctx, cx, cy, cardW, cardH, isSel ? COLOR_PRIMARY : COLOR_BORDER_LIGHT, isSel ? 2 : 1);

                // Big symbol box on left
                this.drawOptionIcon(ctx, slot, opt, cx + 10, cy + Math.floor((cardH - 26) / 2), 26, isSel);

                // Title & formula
                ctx.fillStyle = isSel ? '#ffffff' : COLOR_DARK;
                ctx.font = 'bold 12px Arial';
                ctx.textAlign = 'left';
                ctx.textBaseline = 'middle';
                ctx.fillText(titles[opt.code] + ' (' + opt.code + ')', cx + 44, cy + 16);

                ctx.fillStyle = isSel ? '#e4eeee' : COLOR_MUTED;
                ctx.font = '11px monospace';
                ctx.fillText(formulas[opt.code], cx + 44, cy + 33);

                this.registerHit(cx, cy, cardW, cardH, () => {
                    this.owner.setSlotChar(slot, opt.code);
                });
            }
            return;
        }

        // General compact visual card grid (2 rows)
        const cols = options.length <= 8 ? 4 : (options.length <= 10 ? 5 : 6);
        const rows = Math.ceil(options.length / cols);
        const gap = 5;
        const cardW = Math.floor((w - gap * (cols - 1)) / cols);
        const cardH = Math.floor((h - gap * (rows - 1)) / rows);
        const maxColors = this.owner.getColors();

        for (let i = 0; i < options.length; i++) {
            const opt = options[i];
            const col = i % cols;
            const row = Math.floor(i / cols);
            const cx = x + col * (cardW + gap);
            const cy = y + row * (cardH + gap);
            const isSel = opt.code === selectedChar;
            const isBeyondColors = opt.colorIndex != null && opt.colorIndex > maxColors;

            ctx.fillStyle = isSel ? COLOR_PRIMARY : '#ffffff';
            ctx.fillRect(cx, cy, cardW, cardH);
            this.strokeCrispRect(
                ctx, cx, cy, cardW, cardH,
                isSel ? COLOR_PRIMARY : (isBeyondColors ? '#dde4e4' : COLOR_BORDER_LIGHT),
                isSel ? 2 : 1
            );

            // Icon on left/top
            this.drawOptionIcon(ctx, slot, opt, cx + 6, cy + 6, 20, isSel);

            // Code badge top-right
            ctx.fillStyle = isSel ? '#ffffff' : (isBeyondColors ? COLOR_MUTED : COLOR_DARK);
            ctx.font = 'bold 12px monospace';
            ctx.textAlign = 'right';
            ctx.textBaseline = 'middle';
            ctx.fillText(opt.code, cx + cardW - 6, cy + 16);

            // Short label bottom
            ctx.fillStyle = isSel ? '#ffffff' : (isBeyondColors ? COLOR_MUTED : COLOR_PRIMARY);
            ctx.font = '10px Arial';
            ctx.textAlign = 'center';
            ctx.textBaseline = 'middle';
            ctx.fillText(this.truncateText(ctx, opt.shortLabel, cardW - 6), cx + cardW / 2, cy + cardH - 10);

            this.registerHit(cx, cy, cardW, cardH, () => {
                this.owner.setSlotChar(slot, opt.code);
            });
        }
    }

    // -------------------------------------------------------------------------
    // Expert Mode Panel
    // -------------------------------------------------------------------------

    private drawExpertPanel(ctx: CanvasRenderingContext2D): void {
        const raw = this.owner.getCurrentRule();
        const validation = validateRule(raw);
        const cursor = this.owner.getExpertCursor();

        // Instruction text
        ctx.fillStyle = COLOR_PRIMARY;
        ctx.font = '11px Arial';
        ctx.textAlign = 'left';
        ctx.textBaseline = 'middle';
        ctx.fillText('Saisie directe au clavier (sensible à la casse, 6 caractères) :', 12, 190);

        // Input box
        const boxX = 12;
        const boxY = 200;
        const boxW = 414;
        const boxH = 42;
        const borderColor = validation.valid ? COLOR_PRIMARY : COLOR_ERROR;

        ctx.fillStyle = validation.valid ? '#ffffff' : COLOR_ERROR_BG;
        ctx.fillRect(boxX, boxY, boxW, boxH);
        this.strokeCrispRect(ctx, boxX, boxY, boxW, boxH, borderColor, 2);

        // Draw characters aligned on fixed slots for crisp caret positioning
        const charStep = 22;
        const textStartX = boxX + 14;
        const textMidY = boxY + 17;

        // Subtle position guides 1..6 beneath first 6 characters
        ctx.font = '9px Arial';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        for (let i = 0; i < 6; i++) {
            const sx = textStartX + i * charStep + charStep / 2;
            const slotInvalid = validation.invalidPositions.indexOf(i) !== -1;
            ctx.fillStyle = slotInvalid ? COLOR_ERROR : '#a6b8ba';
            ctx.fillText(String(i + 1), sx, boxY + 34);
            ctx.fillRect(textStartX + i * charStep + 3, boxY + 28, charStep - 6, 1);
        }

        // Draw typed characters
        ctx.font = 'bold 20px monospace';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        for (let i = 0; i < raw.length; i++) {
            const cx = textStartX + i * charStep + charStep / 2;
            const charValid = i < 6 && getOptionForChar(i, raw[i]) != null;
            ctx.fillStyle = charValid ? COLOR_PRIMARY : COLOR_ERROR;
            ctx.fillText(raw[i], cx, textMidY);
        }

        // Blinking caret
        if (this.owner.isCursorVisible()) {
            const caretX = textStartX + cursor * charStep;
            ctx.fillStyle = COLOR_DARK;
            ctx.fillRect(caretX, boxY + 6, 2, 22);
        }

        // Click on input box positions cursor & focuses mobile input
        this.registerHit(boxX, boxY, boxW, boxH, (lx: number) => {
            const idx = Math.round((lx - 14) / charStep);
            this.owner.focusExpertInput(Math.max(0, Math.min(raw.length, idx)));
        });

        // Clear button
        this.drawButton(ctx, 432, 205, 68, 32, 'Effacer', false, raw.length === 0, () => {
            this.owner.clearCurrentRule();
        });

        // Live 6-position analysis table
        const tblX = 12;
        const tblY = 250;
        const tblW = 488;
        const tblH = 168;
        ctx.fillStyle = '#ffffff';
        ctx.fillRect(tblX, tblY, tblW, tblH);

        // Table header
        ctx.fillStyle = COLOR_SOFT_BG;
        ctx.fillRect(tblX, tblY, tblW, 24);
        ctx.fillStyle = COLOR_PRIMARY;
        ctx.font = 'bold 11px Arial';
        ctx.textAlign = 'left';
        ctx.textBaseline = 'middle';
        ctx.fillText('Analyse en direct des 6 positions (cliquer une ligne → mode Guidé)', tblX + 8, tblY + 12);
        ctx.fillStyle = COLOR_BORDER_LIGHT;
        ctx.fillRect(tblX, tblY + 24, tblW, 1);

        const rowH = 23;
        for (let i = 0; i < 6; i++) {
            const ry = tblY + 26 + i * rowH;
            const posMeta = RULE_POSITIONS[i];
            const ch = i < raw.length ? raw[i] : '';
            const opt = getOptionForChar(i, ch);
            const isValid = opt != null;

            if (!isValid) {
                ctx.fillStyle = COLOR_ERROR_BG;
                ctx.fillRect(tblX + 1, ry, tblW - 2, rowH);
            }
            if (i > 0) {
                ctx.fillStyle = '#edf2f2';
                ctx.fillRect(tblX + 1, ry, tblW - 2, 1);
            }

            const midY = ry + rowH / 2 + 0.5;

            // Position title
            ctx.fillStyle = isValid ? COLOR_PRIMARY : COLOR_ERROR;
            ctx.font = 'bold 11px Arial';
            ctx.textAlign = 'left';
            ctx.fillText(posMeta.title, tblX + 8, midY);

            // Character pill
            const pillX = tblX + 132;
            ctx.fillStyle = isValid ? COLOR_SOFT_BG : '#ffffff';
            ctx.fillRect(pillX, ry + 3, 22, 17);
            this.strokeCrispRect(ctx, pillX, ry + 3, 22, 17, isValid ? COLOR_PRIMARY : COLOR_ERROR);
            ctx.fillStyle = isValid ? COLOR_DARK : COLOR_ERROR;
            ctx.font = 'bold 12px monospace';
            ctx.textAlign = 'center';
            ctx.fillText(ch ? ch : '?', pillX + 11, midY);

            // Status & description
            ctx.textAlign = 'left';
            ctx.font = isValid ? '11px Arial' : 'bold 11px Arial';
            ctx.fillStyle = isValid ? COLOR_DARK : COLOR_ERROR;
            const detail = isValid
                ? '✓ ' + opt.description
                : '✗ ' + (ch ? 'Invalide — ' : 'Manquant — ') + EXPERT_HINTS[i];
            ctx.fillText(this.truncateText(ctx, detail, tblW - 170), tblX + 162, midY);

            const targetSlot = i as RulePositionIndex;
            this.registerHit(tblX + 1, ry, tblW - 2, rowH, () => {
                this.owner.openGuidedAtSlot(targetSlot);
            });
        }

        this.strokeCrispRect(ctx, tblX, tblY, tblW, tblH, COLOR_PRIMARY);
    }

    // -------------------------------------------------------------------------
    // Summary Banner & Footer
    // -------------------------------------------------------------------------

    private drawSummaryBanner(ctx: CanvasRenderingContext2D): void {
        const raw = this.owner.getCurrentRule();
        const validation = validateRule(raw);
        const x = 12;
        const y = 424;
        const w = 488;
        const h = 32;

        ctx.fillStyle = validation.valid ? COLOR_SOFT_BG : COLOR_ERROR_BG;
        ctx.fillRect(x, y, w, h);
        this.strokeCrispRect(ctx, x, y, w, h, validation.valid ? COLOR_PRIMARY : COLOR_ERROR);

        ctx.fillStyle = validation.valid ? COLOR_PRIMARY : COLOR_ERROR;
        ctx.font = validation.valid ? '11px Arial' : 'bold 11px Arial';
        ctx.textAlign = 'left';
        ctx.textBaseline = 'middle';

        const text = validation.valid
            ? 'Résumé : ' + validation.summary
            : '! Règle invalide (conservée mais ignorée en jeu) : ' + validation.summary;
        ctx.fillText(this.truncateText(ctx, text, w - 16), x + 8, y + h / 2);
    }

    private drawFooter(ctx: CanvasRenderingContext2D): void {
        const rules = this.owner.getRules();
        let invalidCount = 0;
        rules.forEach(r => {
            if (!validateRule(r).valid) invalidCount++;
        });

        ctx.textAlign = 'left';
        ctx.textBaseline = 'middle';
        ctx.font = '12px Arial';

        if (invalidCount > 0) {
            ctx.fillStyle = COLOR_ERROR;
            const label = invalidCount === 1
                ? '1 règle invalide (conservée, ignorée en jeu)'
                : invalidCount + ' règles invalides (conservées, ignorées en jeu)';
            ctx.fillText(rules.length + ' règles · ' + label, 12, 481);
        } else {
            ctx.fillStyle = COLOR_PRIMARY;
            const label = rules.length <= 1 ? ' règle active' : ' règles actives';
            ctx.fillText(rules.length + label, 12, 481);
        }

        // Validate button [OK]
        this.drawButton(ctx, 444, 469, 56, 24, 'OK', true, false, () => {
            this.owner.confirm();
        });
    }

    // -------------------------------------------------------------------------
    // Vector Illustrations for Rule Options
    // -------------------------------------------------------------------------

    private drawOptionIcon(
        ctx: CanvasRenderingContext2D,
        slot: RulePositionIndex,
        opt: RuleOption,
        x: number,
        y: number,
        size: number,
        inverted: boolean = false
    ): void {
        if (opt.visual === 'neighbor') {
            this.drawNeighborGrid(ctx, opt.code, x, y, size, inverted);
            return;
        }

        if (opt.visual === 'empty') {
            ctx.fillStyle = '#ffffff';
            ctx.fillRect(x + 2, y + 2, size - 4, size - 4);
            this.strokeCrispRect(ctx, x + 2, y + 2, size - 4, size - 4, inverted ? '#ffffff' : COLOR_PRIMARY, 1.5);
            return;
        }

        if (opt.visual === 'filled') {
            // 2x2 mosaic of Cella colors
            const half = Math.floor((size - 4) / 2);
            ctx.fillStyle = GridSprite.COLORS[1];
            ctx.fillRect(x + 2, y + 2, half, half);
            ctx.fillStyle = GridSprite.COLORS[3];
            ctx.fillRect(x + 2 + half, y + 2, half, half);
            ctx.fillStyle = GridSprite.COLORS[5];
            ctx.fillRect(x + 2, y + 2 + half, half, half);
            ctx.fillStyle = GridSprite.COLORS[8];
            ctx.fillRect(x + 2 + half, y + 2 + half, half, half);
            this.strokeCrispRect(ctx, x + 2, y + 2, half * 2, half * 2, inverted ? '#ffffff' : COLOR_DARK);
            return;
        }

        if (opt.visual === 'any') {
            // Half filled, half empty diagonal
            ctx.fillStyle = '#ffffff';
            ctx.fillRect(x + 2, y + 2, size - 4, size - 4);
            ctx.fillStyle = COLOR_ACCENT;
            ctx.beginPath();
            ctx.moveTo(x + 2, y + 2);
            ctx.lineTo(x + size - 2, y + 2);
            ctx.lineTo(x + 2, y + size - 2);
            ctx.closePath();
            ctx.fill();
            this.strokeCrispRect(ctx, x + 2, y + 2, size - 4, size - 4, inverted ? '#ffffff' : COLOR_PRIMARY);
            return;
        }

        if (opt.visual === 'color' && opt.colorIndex != null) {
            ctx.fillStyle = GridSprite.COLORS[opt.colorIndex];
            ctx.fillRect(x + 2, y + 2, size - 4, size - 4);
            this.strokeCrispRect(ctx, x + 2, y + 2, size - 4, size - 4, inverted ? '#ffffff' : COLOR_DARK);
            return;
        }

        if (opt.visual === 'notColor' && opt.colorIndex != null) {
            // Crossed color swatch (matching ColorPickerSprite's visual language)
            ctx.fillStyle = '#ffffff';
            ctx.fillRect(x + 2, y + 2, size - 4, size - 4);
            this.strokeCrispRect(ctx, x + 2, y + 2, size - 4, size - 4, inverted ? '#ffffff' : COLOR_BORDER_LIGHT);
            ctx.strokeStyle = GridSprite.COLORS[opt.colorIndex];
            ctx.lineWidth = 3;
            ctx.beginPath();
            ctx.moveTo(x + 5, y + 5);
            ctx.lineTo(x + size - 5, y + size - 5);
            ctx.moveTo(x + 5, y + size - 5);
            ctx.lineTo(x + size - 5, y + 5);
            ctx.stroke();
            ctx.lineWidth = 1;
            return;
        }

        if ((opt.visual === 'mark' || opt.visual === 'notMark') && opt.markIndex != null) {
            const isNeg = opt.visual === 'notMark';
            ctx.fillStyle = isNeg ? '#ffffff' : COLOR_ACCENT;
            ctx.fillRect(x + 2, y + 2, size - 4, size - 4);
            this.strokeCrispRect(ctx, x + 2, y + 2, size - 4, size - 4, isNeg ? COLOR_ERROR : COLOR_DARK);
            ctx.fillStyle = isNeg ? COLOR_ERROR : COLOR_DARK;
            ctx.font = 'bold 10px Arial';
            ctx.textAlign = 'center';
            ctx.textBaseline = 'middle';
            ctx.fillText('M' + opt.markIndex, x + size / 2, y + size / 2 + 0.5);
            if (isNeg) {
                ctx.strokeStyle = COLOR_ERROR;
                ctx.lineWidth = 1.5;
                ctx.beginPath();
                ctx.moveTo(x + 3, y + size - 3);
                ctx.lineTo(x + size - 3, y + 3);
                ctx.stroke();
                ctx.lineWidth = 1;
            }
            return;
        }

        if (opt.visual === 'number') {
            ctx.fillStyle = inverted ? '#ffffff' : COLOR_SOFT_BG;
            ctx.fillRect(x + 2, y + 2, size - 4, size - 4);
            this.strokeCrispRect(ctx, x + 2, y + 2, size - 4, size - 4, COLOR_PRIMARY);
            ctx.fillStyle = COLOR_PRIMARY;
            ctx.font = 'bold 12px monospace';
            ctx.textAlign = 'center';
            ctx.textBaseline = 'middle';
            ctx.fillText(opt.code, x + size / 2, y + size / 2 + 0.5);
            return;
        }

        if (opt.visual === 'operator') {
            const symbols: { [k: string]: string } = { '=': '=', '!': '≠', '<': '<', '>': '>', 'M': '÷', 'N': '÷' };
            ctx.fillStyle = inverted ? '#ffffff' : COLOR_SOFT_BG;
            ctx.fillRect(x, y, size, size);
            this.strokeCrispRect(ctx, x, y, size, size, COLOR_PRIMARY);
            ctx.fillStyle = COLOR_DARK;
            ctx.font = 'bold ' + Math.round(size * 0.62) + 'px Arial';
            ctx.textAlign = 'center';
            ctx.textBaseline = 'middle';
            ctx.fillText(symbols[opt.code] || opt.code, x + size / 2, y + size / 2 + 0.5);
            if (opt.code === 'N') {
                ctx.strokeStyle = COLOR_ERROR;
                ctx.lineWidth = 1.8;
                ctx.beginPath();
                ctx.moveTo(x + 4, y + size - 4);
                ctx.lineTo(x + size - 4, y + 4);
                ctx.stroke();
                ctx.lineWidth = 1;
            }
            return;
        }

        // Special icons (color groups N..S, cycles, majority, random, etc.)
        if (opt.colorGroup && opt.colorGroup.length > 0) {
            const inner = size - 4;
            const sw = inner / opt.colorGroup.length;
            for (let k = 0; k < opt.colorGroup.length; k++) {
                ctx.fillStyle = GridSprite.COLORS[opt.colorGroup[k]];
                ctx.fillRect(x + 2 + k * sw, y + 2, Math.ceil(sw), inner);
            }
            this.strokeCrispRect(ctx, x + 2, y + 2, inner, inner, inverted ? '#ffffff' : COLOR_DARK);
            return;
        }

        // Glyphs for special operands/actions
        const glyphs: { [k: string]: string } = {
            'I': slot === 5 ? '+1' : '==',
            'J': slot === 5 ? '-1' : '!=',
            'K': slot === 5 ? '↻' : '#',
            'L': '↺',
            'M': '↻*',
            'N': '↺*',
            'O': '↩',
            'o': '∅',
            'P': '★',
            'R': '?'
        };
        ctx.fillStyle = inverted ? '#ffffff' : COLOR_SOFT_BG;
        ctx.fillRect(x + 2, y + 2, size - 4, size - 4);
        this.strokeCrispRect(ctx, x + 2, y + 2, size - 4, size - 4, COLOR_PRIMARY);
        ctx.fillStyle = COLOR_DARK;
        ctx.font = 'bold 10px Arial';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText(glyphs[opt.code] || opt.code, x + size / 2, y + size / 2 + 0.5);
    }

    private drawNeighborGrid(ctx: CanvasRenderingContext2D, code: string, x: number, y: number, size: number, inverted: boolean): void {
        const cell = Math.floor(size / 3);
        const gridSize = cell * 3;
        const ox = x + Math.floor((size - gridSize) / 2);
        const oy = y + Math.floor((size - gridSize) / 2);

        const activeMap: { [k: string]: Array<Array<number>> } = {
            '0': [],
            '2': [[0, 1], [2, 1]],
            '4': [[1, 0], [0, 1], [2, 1], [1, 2]],
            '8': [[0, 0], [1, 0], [2, 0], [0, 1], [2, 1], [0, 2], [1, 2], [2, 2]]
        };
        const active = activeMap[code] || [];

        for (let gx = 0; gx < 3; gx++) {
            for (let gy = 0; gy < 3; gy++) {
                const cx = ox + gx * cell;
                const cy = oy + gy * cell;
                const isCenter = gx === 1 && gy === 1;
                const isActive = active.some(p => p[0] === gx && p[1] === gy);

                if (isCenter) {
                    ctx.fillStyle = COLOR_ERROR;
                } else if (isActive) {
                    ctx.fillStyle = inverted ? COLOR_ACCENT : COLOR_PRIMARY;
                } else {
                    ctx.fillStyle = inverted ? '#3e5c5e' : '#edf2f2';
                }
                ctx.fillRect(cx + 1, cy + 1, cell - 2, cell - 2);
            }
        }
    }

    // -------------------------------------------------------------------------
    // Drawing Helpers
    // -------------------------------------------------------------------------

    private drawButton(
        ctx: CanvasRenderingContext2D,
        x: number,
        y: number,
        w: number,
        h: number,
        label: string,
        active: boolean,
        disabled: boolean,
        onClick: () => void,
        fontSize: number = 12
    ): void {
        if (disabled) {
            ctx.fillStyle = '#f6f8f8';
            ctx.fillRect(x, y, w, h);
            this.strokeCrispRect(ctx, x, y, w, h, '#d0dadb');
            ctx.fillStyle = '#b0c0c2';
        } else if (active) {
            ctx.fillStyle = COLOR_PRIMARY;
            ctx.fillRect(x, y, w, h);
            this.strokeCrispRect(ctx, x, y, w, h, COLOR_PRIMARY);
            ctx.fillStyle = '#ffffff';
        } else {
            ctx.fillStyle = '#ffffff';
            ctx.fillRect(x, y, w, h);
            this.strokeCrispRect(ctx, x, y, w, h, COLOR_PRIMARY);
            ctx.fillStyle = COLOR_PRIMARY;
        }

        ctx.font = (active ? 'bold ' : '') + fontSize + 'px Arial';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText(label, x + w / 2, y + h / 2 + 0.5);

        if (!disabled) {
            this.registerHit(x, y, w, h, onClick);
        }
    }

    private strokeCrispRect(
        ctx: CanvasRenderingContext2D,
        x: number,
        y: number,
        w: number,
        h: number,
        color: string,
        lineWidth: number = 1
    ): void {
        ctx.strokeStyle = color;
        ctx.lineWidth = lineWidth;
        const offset = lineWidth % 2 === 1 ? 0.5 : 0;
        ctx.strokeRect(Math.floor(x) + offset, Math.floor(y) + offset, Math.floor(w) - offset * 2, Math.floor(h) - offset * 2);
        ctx.lineWidth = 1;
    }

    private truncateText(ctx: CanvasRenderingContext2D, text: string, maxWidth: number): string {
        if (ctx.measureText(text).width <= maxWidth) {
            return text;
        }
        let end = text.length;
        while (end > 1 && ctx.measureText(text.substring(0, end) + '…').width > maxWidth) {
            end--;
        }
        return text.substring(0, end) + '…';
    }
}

/**
 * Interactive Rule Editor screen for Cella.
 * Supports guided visual editing (6 elements with explanations & illustrations),
 * direct expert text input, color count adjustment, and non-blocking invalid rules.
 */
export class RuleEditorScreen implements Zepr.GameScreen, Zepr.ClickListener {

    private engine: Zepr.Engine;
    private view: RuleEditorCanvas;

    private rules: Array<string> = [];
    private colors: number = 2;

    private selectedRuleIndex: number = 0;
    private listPage: number = 0;
    private mode: EditorMode = 'guided';
    private activeSlot: RulePositionIndex = 0;
    private activeCategory: string = 'all';

    // Expert input state
    private expertCursor: number = 0;
    private cursorVisible: boolean = true;
    private cursorBlinkTimer: number = 0;

    // Event listeners & mobile input bridge
    private boundKeyDown: (e: KeyboardEvent) => void;
    private boundPaste: (e: ClipboardEvent) => void;
    private hiddenInput: HTMLInputElement;

    constructor() {
        this.view = new RuleEditorCanvas(this);
        this.boundKeyDown = this.onKeyDown.bind(this);
        this.boundPaste = this.onPaste.bind(this);
    }

    public init(engine: Zepr.Engine): void {
        this.engine = engine;
        engine.setBackgroundColor('#ffffff');
        engine.enableMouseControl(true);

        const config: RulesConfig = engine.getData('rulesConfig');
        if (config) {
            this.rules = config.rules ? config.rules.slice() : [];
            this.colors = Math.max(1, Math.min(8, config.colors || 2));
        } else {
            this.rules = [];
            this.colors = 2;
        }

        this.selectedRuleIndex = this.rules.length > 0 ? 0 : -1;
        this.listPage = 0;
        this.mode = 'guided';
        this.activeSlot = 0;
        this.syncCategoryToCurrentSlot();
        this.expertCursor = this.getCurrentRule().length;
        this.cursorVisible = true;
        this.cursorBlinkTimer = 0;

        this.attachInputHandlers();

        engine.addSprite(this.view);
        this.view.markDirty();
    }

    public run(engine: Zepr.Engine, deltaTime?: number): void {
        if (this.mode === 'expert' && this.rules.length > 0) {
            const dt = deltaTime != null && deltaTime > 0 && deltaTime < 1000 ? deltaTime : 16;
            this.cursorBlinkTimer += dt;
            if (this.cursorBlinkTimer >= 500) {
                this.cursorBlinkTimer = 0;
                this.cursorVisible = !this.cursorVisible;
                this.view.markDirty();
            }
        }
    }

    public onClick(engine: Zepr.Engine, point: Zepr.Point, sprites: Array<Zepr.Sprite<any>>): boolean {
        this.view.handleClick(point);
        return true;
    }

    // -------------------------------------------------------------------------
    // State Accessors
    // -------------------------------------------------------------------------

    public getRules(): Array<string> {
        return this.rules;
    }

    public getColors(): number {
        return this.colors;
    }

    public getSelectedRuleIndex(): number {
        return this.selectedRuleIndex;
    }

    public getListPage(): number {
        return this.listPage;
    }

    public getMode(): EditorMode {
        return this.mode;
    }

    public getActiveSlot(): RulePositionIndex {
        return this.activeSlot;
    }

    public getActiveCategory(): string {
        return this.activeCategory;
    }

    public getCurrentRule(): string {
        if (this.selectedRuleIndex < 0 || this.selectedRuleIndex >= this.rules.length) {
            return '';
        }
        return this.rules[this.selectedRuleIndex];
    }

    public getExpertCursor(): number {
        return this.expertCursor;
    }

    public isCursorVisible(): boolean {
        return this.cursorVisible;
    }

    // -------------------------------------------------------------------------
    // User Actions
    // -------------------------------------------------------------------------

    public changeColors(delta: number): void {
        const next = Math.max(1, Math.min(8, this.colors + delta));
        if (next !== this.colors) {
            this.colors = next;
            this.view.markDirty();
        }
    }

    public selectRule(idx: number): void {
        if (idx >= 0 && idx < this.rules.length) {
            this.selectedRuleIndex = idx;
            this.ensureSelectedVisible();
            this.syncCategoryToCurrentSlot();
            this.expertCursor = this.getCurrentRule().length;
            this.syncHiddenInput();
            this.resetCursorBlink();
            this.view.markDirty();
        }
    }

    public addRule(): void {
        const insertAt = this.selectedRuleIndex >= 0 ? this.selectedRuleIndex + 1 : this.rules.length;
        this.rules.splice(insertAt, 0, DEFAULT_NEW_RULE);
        this.selectedRuleIndex = insertAt;
        this.ensureSelectedVisible();
        this.syncCategoryToCurrentSlot();
        this.expertCursor = this.getCurrentRule().length;
        this.syncHiddenInput();
        this.resetCursorBlink();
        this.view.markDirty();
    }

    public deleteSelectedRule(): void {
        if (this.selectedRuleIndex < 0 || this.selectedRuleIndex >= this.rules.length) {
            return;
        }
        this.rules.splice(this.selectedRuleIndex, 1);
        if (this.rules.length === 0) {
            this.selectedRuleIndex = -1;
            this.listPage = 0;
        } else {
            if (this.selectedRuleIndex >= this.rules.length) {
                this.selectedRuleIndex = this.rules.length - 1;
            }
            this.ensureSelectedVisible();
        }
        this.syncCategoryToCurrentSlot();
        this.expertCursor = this.getCurrentRule().length;
        this.syncHiddenInput();
        this.view.markDirty();
    }

    public moveSelectedRule(delta: number): void {
        const idx = this.selectedRuleIndex;
        const target = idx + delta;
        if (idx < 0 || target < 0 || target >= this.rules.length) {
            return;
        }
        const tmp = this.rules[idx];
        this.rules[idx] = this.rules[target];
        this.rules[target] = tmp;
        this.selectedRuleIndex = target;
        this.ensureSelectedVisible();
        this.view.markDirty();
    }

    public changePage(delta: number): void {
        const totalPages = Math.max(1, Math.ceil(this.rules.length / RULES_PER_PAGE));
        const next = Math.max(0, Math.min(totalPages - 1, this.listPage + delta));
        if (next !== this.listPage) {
            this.listPage = next;
            this.view.markDirty();
        }
    }

    public setMode(mode: EditorMode): void {
        if (this.mode !== mode) {
            this.mode = mode;
            if (mode === 'expert') {
                this.expertCursor = this.getCurrentRule().length;
                this.syncHiddenInput();
                this.resetCursorBlink();
            } else {
                this.blurHiddenInput();
                this.syncCategoryToCurrentSlot();
            }
            this.view.markDirty();
        }
    }

    public openGuidedAtSlot(slot: RulePositionIndex): void {
        this.mode = 'guided';
        this.activeSlot = slot;
        this.blurHiddenInput();
        this.syncCategoryToCurrentSlot();
        this.view.markDirty();
    }

    public selectSlot(slot: RulePositionIndex): void {
        this.activeSlot = slot;
        this.syncCategoryToCurrentSlot();
        this.view.markDirty();
    }

    public selectCategory(catId: string): void {
        this.activeCategory = catId;
        this.view.markDirty();
    }

    public setSlotChar(slot: RulePositionIndex, ch: string): void {
        if (this.selectedRuleIndex < 0 || this.selectedRuleIndex >= this.rules.length) {
            return;
        }
        let raw = this.rules[this.selectedRuleIndex];
        // Normalize to 6 characters if editing a malformed rule in guided mode
        const chars: Array<string> = [];
        for (let i = 0; i < 6; i++) {
            chars.push(i < raw.length ? raw[i] : '?');
        }
        chars[slot] = ch;
        this.rules[this.selectedRuleIndex] = chars.join('');
        this.expertCursor = this.rules[this.selectedRuleIndex].length;
        this.syncHiddenInput();
        this.view.markDirty();
    }

    public clearCurrentRule(): void {
        if (this.selectedRuleIndex < 0 || this.selectedRuleIndex >= this.rules.length) {
            return;
        }
        this.rules[this.selectedRuleIndex] = '';
        this.expertCursor = 0;
        this.syncHiddenInput();
        this.resetCursorBlink();
        this.view.markDirty();
    }

    public focusExpertInput(cursorIndex: number): void {
        this.expertCursor = cursorIndex;
        this.resetCursorBlink();
        if (this.hiddenInput) {
            this.syncHiddenInput();
            try {
                this.hiddenInput.focus();
                this.hiddenInput.setSelectionRange(this.expertCursor, this.expertCursor);
            } catch (_e) {
                // Ignore focus errors in restricted environments
            }
        }
        this.view.markDirty();
    }

    public confirm(): void {
        this.detachInputHandlers();
        const result: RulesConfig = {
            rules: this.rules.slice(),
            colors: this.colors
        };
        this.engine.setData('rulesResult', result);
        this.engine.start('main');
    }

    public cancel(): void {
        this.detachInputHandlers();
        this.engine.setData('rulesResult', null);
        this.engine.start('main');
    }

    // -------------------------------------------------------------------------
    // Internal Helpers & Keyboard/Paste Handling
    // -------------------------------------------------------------------------

    private ensureSelectedVisible(): void {
        if (this.selectedRuleIndex >= 0) {
            this.listPage = Math.floor(this.selectedRuleIndex / RULES_PER_PAGE);
        }
    }

    private syncCategoryToCurrentSlot(): void {
        const posMeta = RULE_POSITIONS[this.activeSlot];
        const raw = this.getCurrentRule();
        const ch = this.activeSlot < raw.length ? raw[this.activeSlot] : '';
        const opt = getOptionForChar(this.activeSlot, ch);
        if (opt) {
            this.activeCategory = opt.category;
        } else {
            this.activeCategory = posMeta.categories[0].id;
        }
    }

    private resetCursorBlink(): void {
        this.cursorVisible = true;
        this.cursorBlinkTimer = 0;
    }

    private attachInputHandlers(): void {
        this.detachInputHandlers();
        window.addEventListener('keydown', this.boundKeyDown);
        window.addEventListener('paste', this.boundPaste);

        const input = document.createElement<'input'>('input');
        input.type = 'text';
        input.maxLength = MAX_EXPERT_LENGTH;
        input.autocomplete = 'off';
        input.setAttribute('autocorrect', 'off');
        input.setAttribute('autocapitalize', 'off');
        input.spellcheck = false;
        input.style.position = 'fixed';
        input.style.left = '-9999px';
        input.style.top = '0';
        input.style.opacity = '0';
        input.style.pointerEvents = 'none';
        input.addEventListener('input', () => {
            if (this.mode !== 'expert' || this.selectedRuleIndex < 0) return;
            const cleaned = input.value.replace(/\s+/g, '').substring(0, MAX_EXPERT_LENGTH);
            this.rules[this.selectedRuleIndex] = cleaned;
            const sel = input.selectionStart != null ? input.selectionStart : cleaned.length;
            this.expertCursor = Math.max(0, Math.min(cleaned.length, sel));
            if (input.value !== cleaned) {
                input.value = cleaned;
            }
            this.resetCursorBlink();
            this.view.markDirty();
        });
        document.body.appendChild(input);
        this.hiddenInput = input;
    }

    private detachInputHandlers(): void {
        window.removeEventListener('keydown', this.boundKeyDown);
        window.removeEventListener('paste', this.boundPaste);
        if (this.hiddenInput) {
            if (this.hiddenInput.parentNode) {
                this.hiddenInput.parentNode.removeChild(this.hiddenInput);
            }
            this.hiddenInput = null;
        }
    }

    private syncHiddenInput(): void {
        if (this.hiddenInput) {
            this.hiddenInput.value = this.getCurrentRule();
        }
    }

    private blurHiddenInput(): void {
        if (this.hiddenInput && document.activeElement === this.hiddenInput) {
            this.hiddenInput.blur();
        }
    }

    private onKeyDown(event: KeyboardEvent): void {
        if (this.mode !== 'expert' || this.selectedRuleIndex < 0) {
            return;
        }

        // If hidden input is focused, let native input handle characters & backspace/delete,
        // and only mirror navigation keys
        const inputFocused = this.hiddenInput && document.activeElement === this.hiddenInput;

        if (event.key === 'Escape') {
            event.preventDefault();
            this.setMode('guided');
            return;
        }

        if (event.key === 'Enter') {
            event.preventDefault();
            this.blurHiddenInput();
            return;
        }

        if (inputFocused) {
            if (event.key === 'ArrowLeft' || event.key === 'ArrowRight' || event.key === 'Home' || event.key === 'End') {
                setTimeout(() => {
                    if (this.hiddenInput) {
                        this.expertCursor = this.hiddenInput.selectionStart != null ? this.hiddenInput.selectionStart : this.getCurrentRule().length;
                        this.resetCursorBlink();
                        this.view.markDirty();
                    }
                }, 0);
            }
            return;
        }

        // Allow browser paste shortcut (Ctrl+V / Cmd+V) to fire paste event
        if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 'v') {
            return;
        }

        const raw = this.rules[this.selectedRuleIndex];

        if (event.key === 'Backspace') {
            event.preventDefault();
            if (this.expertCursor > 0) {
                this.rules[this.selectedRuleIndex] = raw.substring(0, this.expertCursor - 1) + raw.substring(this.expertCursor);
                this.expertCursor--;
                this.syncHiddenInput();
                this.resetCursorBlink();
                this.view.markDirty();
            }
            return;
        }

        if (event.key === 'Delete') {
            event.preventDefault();
            if (this.expertCursor < raw.length) {
                this.rules[this.selectedRuleIndex] = raw.substring(0, this.expertCursor) + raw.substring(this.expertCursor + 1);
                this.syncHiddenInput();
                this.resetCursorBlink();
                this.view.markDirty();
            }
            return;
        }

        if (event.key === 'ArrowLeft') {
            event.preventDefault();
            if (this.expertCursor > 0) {
                this.expertCursor--;
                this.resetCursorBlink();
                this.view.markDirty();
            }
            return;
        }

        if (event.key === 'ArrowRight') {
            event.preventDefault();
            if (this.expertCursor < raw.length) {
                this.expertCursor++;
                this.resetCursorBlink();
                this.view.markDirty();
            }
            return;
        }

        if (event.key === 'Home') {
            event.preventDefault();
            this.expertCursor = 0;
            this.resetCursorBlink();
            this.view.markDirty();
            return;
        }

        if (event.key === 'End') {
            event.preventDefault();
            this.expertCursor = raw.length;
            this.resetCursorBlink();
            this.view.markDirty();
            return;
        }

        // Single printable non-whitespace character
        if (!event.ctrlKey && !event.metaKey && !event.altKey && event.key.length === 1 && !/\s/.test(event.key)) {
            event.preventDefault();
            if (raw.length < MAX_EXPERT_LENGTH) {
                this.rules[this.selectedRuleIndex] = raw.substring(0, this.expertCursor) + event.key + raw.substring(this.expertCursor);
                this.expertCursor++;
                this.syncHiddenInput();
                this.resetCursorBlink();
                this.view.markDirty();
            }
        }
    }

    private onPaste(event: ClipboardEvent): void {
        if (this.mode !== 'expert' || this.selectedRuleIndex < 0) {
            return;
        }
        if (this.hiddenInput && document.activeElement === this.hiddenInput) {
            return; // Handled by input event
        }
        const pasted = event.clipboardData ? event.clipboardData.getData('text') : '';
        const cleaned = pasted.replace(/\s+/g, '');
        if (!cleaned) return;

        event.preventDefault();
        const raw = this.rules[this.selectedRuleIndex];
        const combined = (raw.substring(0, this.expertCursor) + cleaned + raw.substring(this.expertCursor)).substring(0, MAX_EXPERT_LENGTH);
        this.rules[this.selectedRuleIndex] = combined;
        this.expertCursor = Math.min(combined.length, this.expertCursor + cleaned.length);
        this.syncHiddenInput();
        this.resetCursorBlink();
        this.view.markDirty();
    }
}
