class DashboardDiceRoller {
    constructor(buttonId) {
        this.triggerButton = document.getElementById(buttonId);
        if (!this.triggerButton) {
            console.warn(`Dice roller trigger button with id "${buttonId}" not found.`);
            return;
        }

        this.overlay = null;
        this.modal = null;
        this.standardView = null;
        this.projectSelectView = null;
        this.projectReadyView = null;

        this.queueDisplays = [];
        this.resultDisplays = [];
        this.advantageToggleButtons = [];
        this.resultContainers = [];

        this.rollButton = null;
        this.clearButton = null;
        this.projectRollButton = null;
        this.projectReadyRollButton = null;
        this.projectManualButton = null;
        this.projectManualInput = null;
        this.projectStatusMessage = null;
        this.projectSelectedLabel = null;
        this.projectHeaderLabel = null;

        this.dayCounterValue = 0;
        this.dayCounterDisplays = [];
        this.projectTypeDialog = null;
        this.projectVariant = null;
        this.retainerDialog = null;
        this.retainerCount = 0;
        this.projectBaseQueue = [];
        this.projectExtraQueue = [];
        this.projectRetainerQueue = [];
        this.projectQueueDisplay = null;

        this.currentRollQueue = [];
        this.advantageEnabled = false;

        this.projectState = {
            mode: 'inactive',
            selectedIndex: null,
            selectedName: '',
            manualActive: false // legacy, no longer toggled
        };

        this.lastPosition = null;
        this.hasCustomPosition = false;
        this.dragState = {
            active: false,
            offsetX: 0,
            offsetY: 0
        };

        this.handleProjectSelection = (event) => this.onProjectSelected(event);
        this.handlePointerMove = (event) => this.onPointerMove(event);
        this.handlePointerUp = () => this.onPointerUp();
        this.handleKeyDown = (event) => {
            if (!this.overlay || this.overlay.classList.contains('hidden')) {
                return;
            }

            if (event.target.closest?.('dialog[open]')) return;
            if (event.key === 'Escape') {
                this.close();
                return;
            }

            if (event.key === 'Enter' && !event.target.closest?.('button,select,input[type=checkbox]')) {
                if (this.projectState.mode === 'ready') {
                    this.completeProjectRoll();
                } else if (this.projectState.mode !== 'selecting') {
                    this.calculateRoll();
                }

                event.preventDefault();
            }
        };
        this.handleResize = () => this.keepModalInBounds();

        this.buildUI();
        this.attachEvents();

        window.addEventListener('resize', this.handleResize);
    }

    buildUI() {
        this.overlay = document.createElement('div');
        this.overlay.className = 'dice-modal-overlay hidden';

        this.modal = document.createElement('div');
        this.modal.className = 'dice-modal';
        this.modal.setAttribute('role', 'dialog');
        this.modal.setAttribute('aria-modal', 'true');
        this.modal.setAttribute('aria-labelledby', 'dice-roller-title');
        this.modal.tabIndex = -1;

        const header = document.createElement('div');
        header.className = 'dice-modal-header';
        header.addEventListener('pointerdown', (event) => this.startDrag(event));

        const title = document.createElement('h2');
        title.id = 'dice-roller-title';
        title.className = 'dice-modal-title';
        title.textContent = 'Dice Roller';

        const projectLabel = document.createElement('div');
        projectLabel.className = 'dice-modal-project-label';
        projectLabel.innerHTML = 'Rolling for: <span class="dice-project-name">(none)</span>';
        projectLabel.setAttribute('aria-live', 'polite');
        projectLabel.hidden = true;
        this.projectSelectedLabel = projectLabel.querySelector('.dice-project-name');
        this.projectHeaderLabel = projectLabel;

        const closeBtn = document.createElement('button');
        closeBtn.type = 'button';
        closeBtn.className = 'dice-modal-close';
        closeBtn.setAttribute('aria-label', 'Close dice roller');
        closeBtn.innerHTML = '&times;';
        closeBtn.addEventListener('click', () => this.close());

        const headingGroup = document.createElement('div');
        headingGroup.className = 'dice-modal-heading-group';
        headingGroup.appendChild(title);
        headingGroup.appendChild(projectLabel);

        header.appendChild(headingGroup);
        header.appendChild(closeBtn);

        const content = document.createElement('div');
        content.className = 'dice-modal-content';

        this.standardView = this.createStandardView();
        this.projectSelectView = this.createProjectSelectView();
        this.projectReadyView = this.createProjectReadyView();

        content.appendChild(this.standardView);
        content.appendChild(this.projectSelectView);
        content.appendChild(this.projectReadyView);

        this.modal.appendChild(header);
        this.modal.appendChild(content);
        this.overlay.appendChild(this.modal);
        this.projectTypeDialog = this.createProjectTypeDialog();
        if (this.projectTypeDialog) {
            this.overlay.appendChild(this.projectTypeDialog);
        }
        this.retainerDialog = this.createRetainerDialog();
        if (this.retainerDialog) {
            this.overlay.appendChild(this.retainerDialog);
        }
        document.body.appendChild(this.overlay);

        this.setProjectMode('inactive');
        this.updateQueueDisplay();
        this.resetResultDisplays();
    }

    createDivider() {
        const divider = document.createElement('div');
        divider.className = 'dice-divider';
        return divider;
    }

    createDayCounterControl() {
        const wrapper = document.createElement('div');
        wrapper.className = 'dice-day-counter';

        const label = document.createElement('div');
        label.className = 'dice-day-counter__label';
        label.textContent = 'Day Counter';
        wrapper.appendChild(label);

        const controls = document.createElement('div');
        controls.className = 'dice-day-counter__controls';

        const downBtn = document.createElement('button');
        downBtn.type = 'button';
        downBtn.className = 'dice-day-counter__btn dice-day-counter__btn--down';
        downBtn.setAttribute('aria-label', 'One fewer day');
        downBtn.textContent = '▼';
        downBtn.addEventListener('click', () => this.changeDayCounter(-1));
        controls.appendChild(downBtn);

        const display = document.createElement('div');
        display.className = 'dice-day-counter__value';
        controls.appendChild(display);
        this.dayCounterDisplays.push(display);

        const upBtn = document.createElement('button');
        upBtn.type = 'button';
        upBtn.className = 'dice-day-counter__btn dice-day-counter__btn--up';
        upBtn.setAttribute('aria-label', 'One more day');
        upBtn.textContent = '▲';
        upBtn.addEventListener('click', () => this.changeDayCounter(1));
        controls.appendChild(upBtn);

        wrapper.appendChild(controls);
        this.updateDayCounterDisplays();

        return wrapper;
    }

    createProjectTypeDialog() {
        const dialog = document.createElement('div');
        dialog.className = 'dice-project-type-dialog hidden';

        const card = document.createElement('div');
        card.className = 'dice-project-type-dialog__card';

        const header = document.createElement('div');
        header.className = 'dice-project-type-dialog__header';
        const title = document.createElement('h3');
        title.textContent = 'Pick a project type';
        header.appendChild(title);

        const closeBtn = document.createElement('button');
        closeBtn.type = 'button';
        closeBtn.className = 'dice-project-type-dialog__close';
        closeBtn.innerHTML = '&times;';
        closeBtn.addEventListener('click', () => this.close());
        header.appendChild(closeBtn);
        card.appendChild(header);

        const body = document.createElement('div');
        body.className = 'dice-project-type-dialog__body';

        const schoolBtn = document.createElement('button');
        schoolBtn.type = 'button';
        schoolBtn.className = 'dice-project-type-dialog__option';
        schoolBtn.textContent = 'School Project +2';
        schoolBtn.addEventListener('click', () => this.selectProjectVariant('school'));
        body.appendChild(schoolBtn);

        const normalBtn = document.createElement('button');
        normalBtn.type = 'button';
        normalBtn.className = 'dice-project-type-dialog__option dice-project-type-dialog__option--normal';
        normalBtn.textContent = 'Normal Project +4';
        normalBtn.addEventListener('click', () => this.selectProjectVariant('normal'));
        body.appendChild(normalBtn);

        card.appendChild(body);
        dialog.appendChild(card);
        return dialog;
    }

    createRetainerDialog() {
        const dialog = document.createElement('div');
        dialog.className = 'dice-retainer-dialog hidden';

        const card = document.createElement('div');
        card.className = 'dice-retainer-dialog__card';

        const header = document.createElement('div');
        header.className = 'dice-retainer-dialog__header';
        const title = document.createElement('h3');
        title.textContent = 'Retainers Rolling';
        header.appendChild(title);

        const closeBtn = document.createElement('button');
        closeBtn.type = 'button';
        closeBtn.className = 'dice-retainer-dialog__close';
        closeBtn.innerHTML = '&times;';
        closeBtn.addEventListener('click', () => this.close());
        header.appendChild(closeBtn);
        card.appendChild(header);

        const body = document.createElement('div');
        body.className = 'dice-retainer-dialog__body';

        const label = document.createElement('p');
        label.className = 'dice-retainer-dialog__label';
        label.textContent = 'Number of retainers rolling during this time:';
        body.appendChild(label);

        const controls = document.createElement('div');
        controls.className = 'dice-retainer-dialog__controls';

        const downBtn = document.createElement('button');
        downBtn.type = 'button';
        downBtn.className = 'dice-retainer-dialog__btn dice-retainer-dialog__btn--down';
        downBtn.textContent = '▼';
        downBtn.addEventListener('click', () => this.changeRetainerCount(-1));
        controls.appendChild(downBtn);

        const display = document.createElement('div');
        display.className = 'dice-retainer-dialog__value';
        display.textContent = '0';
        controls.appendChild(display);
        this.retainerCountDisplay = display;

        const upBtn = document.createElement('button');
        upBtn.type = 'button';
        upBtn.className = 'dice-retainer-dialog__btn dice-retainer-dialog__btn--up';
        upBtn.textContent = '▲';
        upBtn.addEventListener('click', () => this.changeRetainerCount(1));
        controls.appendChild(upBtn);

        body.appendChild(controls);

        const info = document.createElement('p');
        info.className = 'dice-retainer-dialog__info';
        info.textContent = 'Each retainer adds 2d10 + 2 per day selected.';
        body.appendChild(info);

        const confirmBtn = document.createElement('button');
        confirmBtn.type = 'button';
        confirmBtn.className = 'dice-retainer-dialog__confirm';
        confirmBtn.textContent = 'Continue';
        confirmBtn.addEventListener('click', () => this.confirmRetainerSelection());
        body.appendChild(confirmBtn);

        card.appendChild(body);
        dialog.appendChild(card);
        return dialog;
    }

    changeRetainerCount(delta) {
        const nextValue = Math.max(0, this.retainerCount + delta);
        this.retainerCount = nextValue;
        if (this.retainerCountDisplay) {
            this.retainerCountDisplay.textContent = this.retainerCount.toString();
        }
    }

    resetRetainerCount() {
        this.retainerCount = 0;
        if (this.retainerCountDisplay) {
            this.retainerCountDisplay.textContent = '0';
        }
    }

    showRetainerDialog() {
        this.resetRetainerCount();
        if (this.retainerDialog) {
            this.retainerDialog.classList.remove('hidden');
        }
        if (this.modal) {
            this.modal.classList.add('dice-modal--hidden');
        }
    }

    hideRetainerDialog() {
        if (this.retainerDialog) {
            this.retainerDialog.classList.add('hidden');
        }
        if (this.modal) {
            this.modal.classList.remove('dice-modal--hidden');
        }
    }

    confirmRetainerSelection() {
        this.hideRetainerDialog();
        this.finalizeProjectSetup();
    }

    changeDayCounter(delta) {
        const nextValue = Math.max(0, this.dayCounterValue + delta);
        this.dayCounterValue = nextValue;
        this.updateDayCounterDisplays();
        this.calendarRoll?.daysChanged(nextValue);

        if (this.projectState.mode === 'ready') {
            if (this.dayCounterValue === 0) {
                this.projectBaseQueue = [];
                this.projectRetainerQueue = [];
                this.currentRollQueue = [...this.projectExtraQueue];
                this.updateQueueDisplay();
                this.updateProjectStatusMessage('Set the day counter above 0 to queue the base roll, or add modifiers manually.');
                return;
            }

            if (!this.projectVariant) {
                this.updateProjectStatusMessage('Select School Project +2 or Normal Project +4 to continue.');
                this.showProjectTypeDialog();
                return;
            }

            this.applyProjectBaseQueue(false);
        }
    }

    updateDayCounterDisplays() {
        this.dayCounterDisplays.forEach((display) => {
            if (display) {
                display.textContent = this.dayCounterValue.toString();
            }
        });
    }

    computeProjectBaseQueue() {
        const dayCount = Math.max(0, this.dayCounterValue);
        if (dayCount === 0 || !this.projectVariant) {
            this.projectRetainerQueue = [];
            return [];
        }

        // Zepha gets 6d10 per day instead of 5d10
        const dicePerDay = (typeof currentUser === 'string' && currentUser.toLowerCase() === 'zepha') ? 6 : 5;
        const diceCount = dicePerDay * dayCount;
        const modifierPerDay = this.projectVariant === 'school' ? 6 : 12;
        const modifier = modifierPerDay * dayCount;
        const modifierText = modifier >= 0 ? `+${modifier}` : `${modifier}`;

        const queue = [`${diceCount}d10`, modifierText];

        // Compute retainer queue separately: 2d10+2 per retainer per day
        // Retainer dice are NOT affected by advantage (rolled only once)
        if (this.retainerCount > 0) {
            const retainerDiceCount = 2 * this.retainerCount * dayCount;
            const retainerModifier = 2 * this.retainerCount * dayCount;
            this.projectRetainerQueue = [`${retainerDiceCount}d10`, `+${retainerModifier}`];
        } else {
            this.projectRetainerQueue = [];
        }

        return queue;
    }

    applyProjectBaseQueue(resetExtras = false) {
        if (!this.projectVariant) {
            return;
        }

        this.projectBaseQueue = this.computeProjectBaseQueue();
        if (resetExtras) {
            this.projectExtraQueue = [];
        }

        // Combine base queue + retainer queue + extra queue for display
        this.currentRollQueue = [...this.projectBaseQueue, ...this.projectRetainerQueue, ...this.projectExtraQueue];
        this.updateQueueDisplay();
    }

    selectProjectVariant(variant) {
        this.projectVariant = variant;
        this.hideProjectTypeDialog();

        // School projects cannot use retainers, skip the retainer dialog
        if (variant === 'school') {
            this.resetRetainerCount();
            this.finalizeProjectSetup();
        } else {
            this.showRetainerDialog();
        }
    }

    showProjectTypeDialog() {
        if (this.projectTypeDialog) {
            this.projectTypeDialog.classList.remove('hidden');
        }
        if (this.modal) {
            this.modal.classList.add('dice-modal--hidden');
        }
    }

    hideProjectTypeDialog() {
        if (this.projectTypeDialog) {
            this.projectTypeDialog.classList.add('hidden');
        }
        if (this.modal) {
            this.modal.classList.remove('dice-modal--hidden');
        }
    }

    createQuickButton(text, value, extraClass = '') {
        const button = document.createElement('button');
        button.type = 'button';
        button.className = `dice-btn ${extraClass}`.trim();
        button.textContent = text;
        button.addEventListener('click', () => this.addToQueue(value));
        return button;
    }

    createStandardView() {
        const container = document.createElement('div');
        container.className = 'dice-view dice-view--standard';

        // ── Calculator Screen (result + queue at top) ──
        const screen = document.createElement('div');
        screen.className = 'dice-result-screen';
        screen.setAttribute('aria-live', 'polite');

        const queueDisplay = document.createElement('div');
        queueDisplay.className = 'dice-queue-display';
        screen.appendChild(queueDisplay);
        this.queueDisplays.push(queueDisplay);

        const resultTotal = document.createElement('div');
        resultTotal.className = 'dice-result-total';
        const resultDetail = document.createElement('div');
        resultDetail.className = 'dice-result-detail';
        screen.appendChild(resultTotal);
        screen.appendChild(resultDetail);
        this.resultDisplays.push({ total: resultTotal, detail: resultDetail });
        // Don't push screen to resultContainers - screen should always be visible

        container.appendChild(screen);

        // ── Roll / Clear / Advantage row (right under the screen) ──
        const actionRow = document.createElement('div');
        actionRow.className = 'dice-actions';

        const controls = document.createElement('div');
        controls.className = 'dice-actions__controls';

        const rollBtn = document.createElement('button');
        rollBtn.type = 'button';
        rollBtn.className = 'dice-roll-btn';
        rollBtn.textContent = 'Roll';
        rollBtn.addEventListener('click', () => this.calculateRoll());
        controls.appendChild(rollBtn);
        this.rollButton = rollBtn;

        const clearBtn = document.createElement('button');
        clearBtn.type = 'button';
        clearBtn.className = 'dice-clear-btn';
        clearBtn.textContent = 'Clear';
        clearBtn.addEventListener('click', () => this.clearQueue());
        controls.appendChild(clearBtn);
        this.clearButton = clearBtn;

        const advantageToggle = document.createElement('button');
        advantageToggle.type = 'button';
        advantageToggle.className = 'dice-advantage-toggle';
        advantageToggle.textContent = 'Advantage: Off';
        advantageToggle.setAttribute('aria-pressed', 'false');
        advantageToggle.addEventListener('click', () => this.toggleAdvantage());
        controls.appendChild(advantageToggle);
        this.advantageToggleButtons.push(advantageToggle);

        actionRow.appendChild(controls);
        container.appendChild(actionRow);

        // ── Power Roll (main button) ──
        const powerRow = document.createElement('div');
        powerRow.className = 'dice-row dice-row--quick dice-row--quick-primary';
        powerRow.appendChild(this.createQuickButton('Power Roll', '2d10', 'dice-btn--accent dice-btn--power'));
        container.appendChild(powerRow);

        // ── Edge / Bane row ──
        const edgeBaneRow = document.createElement('div');
        edgeBaneRow.className = 'dice-row dice-row--edge-bane';
        edgeBaneRow.appendChild(this.createQuickButton('Edge (+2)', '+2', 'dice-btn--edge'));
        edgeBaneRow.appendChild(this.createQuickButton('Bane (-2)', '-2', 'dice-btn--bane'));
        container.appendChild(edgeBaneRow);

        container.appendChild(this.createDivider());

        // ── Modifier buttons ──
        const modifierRow = document.createElement('div');
        modifierRow.className = 'dice-row dice-row--modifiers';
        modifierRow.appendChild(this.createQuickButton('-1', '-1'));
        modifierRow.appendChild(this.createQuickButton('+1', '+1'));
        modifierRow.appendChild(this.createQuickButton('+2', '+2'));
        container.appendChild(modifierRow);

        // ── Dice grid ──
        const diceRow = document.createElement('div');
        diceRow.className = 'dice-row dice-row--grid';
        [
            { label: 'D2', value: '1d2' },
            { label: 'D4', value: '1d4' },
            { label: 'D6', value: '1d6' },
            { label: 'D8', value: '1d8' },
            { label: 'D10', value: '1d10' }
        ].forEach(({ label, value }) => {
            const btn = this.createQuickButton(label, value);
            diceRow.appendChild(btn);
        });
        container.appendChild(diceRow);

        container.appendChild(this.createDivider());

        // ── Project section (bottom) ──
        const projectSection = document.createElement('div');
        projectSection.className = 'dice-project-section';

        const projectHeader = document.createElement('div');
        projectHeader.className = 'dice-project-section__header';

        const projectLabel = document.createElement('span');
        projectLabel.className = 'dice-project-section__label';
        projectLabel.textContent = 'Project Rolling';
        projectHeader.appendChild(projectLabel);

        projectHeader.appendChild(this.createDayCounterControl());
        projectSection.appendChild(projectHeader);

        const projectBtn = document.createElement('button');
        projectBtn.type = 'button';
        projectBtn.className = 'dice-project-btn';
        projectBtn.textContent = 'Project Roll';
        projectBtn.addEventListener('click', () => this.startProjectRollFlow());
        projectSection.appendChild(projectBtn);
        this.projectRollButton = projectBtn;

        container.appendChild(projectSection);

        return container;
    }

    createProjectSelectView() {
        const container = document.createElement('div');
        container.className = 'dice-view dice-view--project-select';

        const message = document.createElement('p');
        message.className = 'dice-project-message';
        message.textContent = 'Pick a project to start a project roll.';
        container.appendChild(message);

        const hint = document.createElement('p');
        hint.className = 'dice-project-hint';
        hint.textContent = 'Click a project from the Projects list. You can cancel to return to normal dice rolling.';
        container.appendChild(hint);

        const actions = document.createElement('div');
        actions.className = 'dice-project-select-actions';

        const cancelBtn = document.createElement('button');
        cancelBtn.type = 'button';
        cancelBtn.className = 'dice-project-cancel';
        cancelBtn.textContent = 'Cancel';
        cancelBtn.addEventListener('click', () => this.cancelProjectRoll());
        actions.appendChild(cancelBtn);

        container.appendChild(actions);
        return container;
    }

    createProjectReadyView() {
        const container = document.createElement('div');
        container.className = 'dice-view dice-view--project-ready';
        // Projects opens this view directly, skipping the normal roller's counter.
        container.appendChild(this.createDayCounterControl());

        // ── Calculator Screen (result + queue at top) ──
        const screen = document.createElement('div');
        screen.className = 'dice-result-screen';
        screen.setAttribute('aria-live', 'polite');

        const screenQueueDisplay = document.createElement('div');
        screenQueueDisplay.className = 'dice-queue-display';
        screen.appendChild(screenQueueDisplay);
        this.queueDisplays.push(screenQueueDisplay);
        this.projectQueueDisplay = screenQueueDisplay;

        const screenResultTotal = document.createElement('div');
        screenResultTotal.className = 'dice-result-total';
        const screenResultDetail = document.createElement('div');
        screenResultDetail.className = 'dice-result-detail';
        screen.appendChild(screenResultTotal);
        screen.appendChild(screenResultDetail);
        this.resultDisplays.push({ total: screenResultTotal, detail: screenResultDetail });

        container.appendChild(screen);

        // ── Roll / Clear / Advantage row (right under the screen) ──
        const actionRow = document.createElement('div');
        actionRow.className = 'dice-actions';

        const actionControls = document.createElement('div');
        actionControls.className = 'dice-actions__controls';

        const rollBtn2 = document.createElement('button');
        rollBtn2.type = 'button';
        rollBtn2.className = 'dice-project-roll-btn';
        rollBtn2.textContent = 'Roll Project';
        rollBtn2.addEventListener('click', () => this.completeProjectRoll());
        actionControls.appendChild(rollBtn2);
        this.projectReadyRollButton = rollBtn2;

        const clearBtn2 = document.createElement('button');
        clearBtn2.type = 'button';
        clearBtn2.className = 'dice-clear-btn';
        clearBtn2.textContent = 'Clear';
        clearBtn2.addEventListener('click', () => {
            this.clearQueue();
            this.updateProjectStatusMessage('Add dice for the project roll.');
        });
        actionControls.appendChild(clearBtn2);

        const advantageToggle2 = document.createElement('button');
        advantageToggle2.type = 'button';
        advantageToggle2.className = 'dice-advantage-toggle dice-advantage-toggle--project';
        advantageToggle2.textContent = 'Advantage: Off';
        advantageToggle2.setAttribute('aria-pressed', 'false');
        advantageToggle2.addEventListener('click', () => this.toggleAdvantage());
        actionControls.appendChild(advantageToggle2);
        this.advantageToggleButtons.push(advantageToggle2);

        actionRow.appendChild(actionControls);
        container.appendChild(actionRow);

        const projectPowerRow = document.createElement('div');
        projectPowerRow.className = 'dice-row dice-row--quick dice-row--quick-primary';

        const powerBtn = document.createElement('button');
        powerBtn.type = 'button';
        powerBtn.className = 'dice-btn dice-btn--accent dice-btn--power';
        powerBtn.textContent = 'Power Roll';
        powerBtn.addEventListener('click', () => this.addProjectBaseRoll('2d10'));
        projectPowerRow.appendChild(powerBtn);

        const eveningBtn = document.createElement('button');
        eveningBtn.type = 'button';
        eveningBtn.className = 'dice-btn dice-btn--accent dice-btn--evening';
        eveningBtn.textContent = 'Evening Project Roll';
        eveningBtn.addEventListener('click', () => this.addProjectBaseRoll('1d10'));
        projectPowerRow.appendChild(eveningBtn);
        container.appendChild(projectPowerRow);

        const projectModifierRow = document.createElement('div');
        projectModifierRow.className = 'dice-row dice-row--quick dice-row--quick-secondary';
        projectModifierRow.appendChild(this.createQuickButton('Edge', '+2'));
        projectModifierRow.appendChild(this.createQuickButton('Bane', '-2'));
        projectModifierRow.appendChild(this.createQuickButton('+1', '+1'));
        projectModifierRow.appendChild(this.createQuickButton('+2', '+2'));
        container.appendChild(projectModifierRow);

        container.appendChild(this.createDivider());

        const manualRow = document.createElement('div');
        manualRow.className = 'dice-project-manual';

        const manualLabel = document.createElement('label');
        manualLabel.className = 'dice-project-manual-label';
        manualLabel.textContent = 'Manual Result';
        manualLabel.htmlFor = 'dice-project-manual-input';
        manualRow.appendChild(manualLabel);

        const manualInput = document.createElement('input');
        manualInput.type = 'number';
        manualInput.id = 'dice-project-manual-input';
        manualInput.className = 'dice-project-manual-input';
        manualInput.placeholder = 'Enter a result';
        manualInput.addEventListener('input', () => {
            this.updateProjectRollButtonState();
        });
        manualRow.appendChild(manualInput);
        this.projectManualInput = manualInput;

        container.appendChild(manualRow);

        this.updateProjectRollButtonState();

        const status = document.createElement('div');
        status.className = 'dice-project-status';
        container.appendChild(status);
        this.projectStatusMessage = status;

        return container;
    }

    attachEvents() {
        this.triggerButton.addEventListener('click', () => this.open());
    }

    open() {
        if (!this.overlay || !this.modal) {
            return;
        }

        const wasHidden = this.overlay.classList.contains('hidden');
        this.overlay.classList.remove('hidden');
        document.addEventListener('keydown', this.handleKeyDown);

        if (wasHidden && window.UIKit) {
            window.UIKit.openModal(this.modal, {
                onClose: () => this.close(),
                initialFocus: this.modal
            });
        }

        requestAnimationFrame(() => {
            if (!this.modal) {
                return;
            }

            if (this.hasCustomPosition && this.lastPosition) {
                this.applyLastPosition();
            } else {
                this.centerModal();
            }

            this.modal.focus();
        });
    }

    close() {
        if (this.calendarRoll?.sending) return;
        if (!this.overlay) {
            return;
        }

        const wasOpen = !this.overlay.classList.contains('hidden');
        this.overlay.classList.add('hidden');
        document.removeEventListener('keydown', this.handleKeyDown);
        this.onPointerUp();
        this.cancelProjectRoll();

        if (wasOpen && window.UIKit) {
            window.UIKit.closeModal(this.modal);
        }
    }

    setProjectMode(mode) {
        this.projectState.mode = mode;

        if (this.standardView) {
            this.standardView.style.display = mode === 'inactive' ? '' : 'none';
        }
        if (this.projectSelectView) {
            this.projectSelectView.style.display = mode === 'selecting' ? '' : 'none';
        }
        if (this.projectReadyView) {
            this.projectReadyView.style.display = mode === 'ready' ? '' : 'none';
        }

        if (this.projectHeaderLabel) {
            if (mode === 'ready') {
                this.projectHeaderLabel.hidden = false;
            } else {
                this.projectHeaderLabel.hidden = true;
                if (this.projectSelectedLabel) {
                    this.projectSelectedLabel.textContent = '(none)';
                }
            }
        }

        this.updateOverlayAppearance();

        if (mode !== 'ready') {
            this.updateProjectRollButtonState();
        }

        if (mode === 'inactive') {
            this.calendarRoll?.dispose();
            this.calendarRoll = null;
            document.removeEventListener('click', this.handleProjectSelection, true);
            this.projectState.selectedIndex = null;
            this.projectState.selectedName = '';
            this.projectVariant = null;
            this.projectBaseQueue = [];
            this.projectExtraQueue = [];
            this.projectRetainerQueue = [];
            this.clearProjectManualInput();
            this.updateProjectStatusMessage('');
            this.hideProjectTypeDialog();
        }
    }

    updateOverlayAppearance() {
        if (!this.overlay) {
            return;
        }

        const selecting = this.projectState.mode === 'selecting';
        this.overlay.classList.toggle('dice-modal-overlay--project-select', selecting);
    }

    startProjectRollFlow() {
        this.focusProjectsSection();
        this.positionDiceModalForProjectRoll();
        this.projectVariant = null;
        this.projectBaseQueue = [];
        this.projectExtraQueue = [];
        this.projectRetainerQueue = [];
        this.clearQueue();
        this.clearProjectManualInput();
        this.setProjectMode('selecting');
        document.addEventListener('click', this.handleProjectSelection, true);
    }

    startProjectRollForProject(index, name, projectId = '') {
        this.open();
        this.focusProjectsSection();
        this.positionDiceModalForProjectRoll();
        this.projectVariant = null;
        this.projectBaseQueue = [];
        this.projectExtraQueue = [];
        this.projectRetainerQueue = [];
        this.clearQueue();
        this.clearProjectManualInput();
        this.applyProjectSelection(index, name, projectId);
    }

    restartProjectSelection() {
        this.clearQueue();
        this.projectState.selectedIndex = null;
        this.projectState.selectedName = '';
        this.projectVariant = null;
        this.projectBaseQueue = [];
        this.projectExtraQueue = [];
        this.projectRetainerQueue = [];
        this.clearProjectManualInput();
        this.updateProjectStatusMessage('Pick a project to continue.');
        this.setProjectMode('selecting');
        document.addEventListener('click', this.handleProjectSelection, true);
    }

    cancelProjectRoll() {
        if (this.projectState.mode === 'inactive') {
            return;
        }

        document.removeEventListener('click', this.handleProjectSelection, true);
        this.projectVariant = null;
        this.retainerCount = 0;
        this.projectBaseQueue = [];
        this.projectExtraQueue = [];
        this.projectRetainerQueue = [];
        this.hideProjectTypeDialog();
        this.hideRetainerDialog();
        this.setProjectMode('inactive');
        this.clearQueue();
    }

    onProjectSelected(event) {
        const projectItem = event.target.closest('#projects-list .project-item');
        if (!projectItem) {
            return;
        }

        event.preventDefault();
        event.stopPropagation();

        const header = projectItem.querySelector('.project-header h3');
        const name = header ? header.textContent.trim() : 'Project';
        const indexAttr = projectItem.getAttribute('data-project-index');
        const index = indexAttr ? parseInt(indexAttr, 10) : null;

        if (index === null || Number.isNaN(index)) {
            this.updateProjectStatusMessage('Could not determine which project was selected.');
            return;
        }

        this.applyProjectSelection(index, name, projectItem.dataset.projectId || '');
    }

    applyProjectSelection(index, name, projectId = '') {
        document.removeEventListener('click', this.handleProjectSelection, true);

        this.projectState.selectedIndex = index;
        this.projectState.selectedName = name;
        this.projectState.projectId = projectId;
        this.projectState.characterId = window.currentCharacter;
        if (this.projectSelectedLabel) {
            this.projectSelectedLabel.textContent = name;
        }

        this.clearQueue();
        this.clearProjectManualInput();
        this.projectState.manualActive = false;

        if (this.dayCounterValue === 0) {
            this.projectVariant = null;
            this.finalizeProjectSetup();
            return;
        }

        this.updateProjectStatusMessage('Choose School Project +2 or Normal Project +4.');
        this.showProjectTypeDialog();
    }

    finalizeProjectSetup() {
        const hasProject = this.projectState.selectedIndex !== null && !Number.isNaN(this.projectState.selectedIndex);

        if (!hasProject) {
            this.updateProjectStatusMessage('Pick a project to continue.');
            return;
        }

        if (!this.projectVariant && this.dayCounterValue > 0) {
            this.updateProjectStatusMessage('Select School Project +2 or Normal Project +4 to continue.');
            return;
        }

        this.setProjectMode('ready');
        this.applyProjectBaseQueue(true);
        const hasBaseQueue = this.projectBaseQueue.length > 0;
        if (hasBaseQueue) {
            this.updateProjectStatusMessage('Project base roll queued. Add modifiers or roll when ready.');
            this.flashProjectQueue();
        } else {
            this.updateProjectStatusMessage('Set the day counter above 0 to queue the base roll, or add modifiers manually.');
        }
    }

    flashProjectQueue() {
        if (!this.projectQueueDisplay) {
            return;
        }

        const element = this.projectQueueDisplay;
        element.classList.remove('dice-queue-display--flash');
        void element.offsetWidth;
        element.classList.add('dice-queue-display--flash');

        const removeClass = () => element.classList.remove('dice-queue-display--flash');
        element.addEventListener('animationend', removeClass, { once: true });
        setTimeout(removeClass, 1600);
    }

    clearProjectManualInput() {
        if (this.projectManualInput) {
            this.projectManualInput.value = '';
        }
        this.updateProjectRollButtonState();
    }

    updateProjectStatusMessage(message = '') {
        if (this.projectStatusMessage) {
            this.projectStatusMessage.textContent = message || '';
        }
    }

    addProjectBaseRoll(diceNotation) {
        if (this.projectState.mode === 'selecting') {
            return;
        }

        this.addToQueue(diceNotation);
    }

    completeProjectRoll() {
        if (this.calendarRoll && !this.calendarRoll.canRoll()) return;
        if (this.projectState.mode !== 'ready') {
            this.updateProjectStatusMessage('Pick a project first.');
            return;
        }

        const projectIndex = this.projectState.selectedIndex;
        const projectId = this.projectState.projectId || '';
        const projectName = this.projectState.selectedName || `Project ${typeof projectIndex === 'number' ? projectIndex + 1 : ''}`;
        const characterId = this.projectState.characterId || window.currentCharacter || '';

        const manualValueRaw = this.projectManualInput ? this.projectManualInput.value.trim() : '';
        if (manualValueRaw !== '') {
            const manualValue = Number(manualValueRaw);
            if (!Number.isFinite(manualValue)) {
                this.updateProjectStatusMessage('Please enter a valid number for the manual result.');
                return;
            }

            const manualRollResult = {
                total: manualValue,
                components: [],
                breakdown: [],
                expression: `Manual: ${manualValue}`,
                manualEntry: {
                    active: true,
                    value: manualValue
                },
                advantage: { active: false }
            };

            if (this.calendarRoll) return this.calendarRoll.submit(manualRollResult);
            this.updateResultDisplay(manualRollResult);
            this.publishRollToChat('project_roll', manualRollResult, {
                projectId,
                projectName,
                projectIndex,
                characterId,
                status: 'pending'
            });
            this.updateProjectStatusMessage('Manual result submitted to chat.');
            this.projectManualInput.value = '';
            this.currentRollQueue = [];
            this.updateQueueDisplay();
            this.setProjectMode('inactive');
            return;
        }

        if (this.currentRollQueue.length === 0) {
            this.updateProjectStatusMessage('Add dice to the roll before continuing.');
            return;
        }

        try {
            const rollResult = this.resolveCurrentRollResult();
            if (!rollResult) {
                this.updateProjectStatusMessage('Unable to roll. Please try again.');
                return;
            }

            if (this.calendarRoll) return this.calendarRoll.submit(rollResult);
            this.updateResultDisplay(rollResult);
            this.publishRollToChat('project_roll', rollResult, {
                projectId,
                projectName,
                projectIndex,
                characterId,
                status: 'pending'
            });
            this.updateProjectStatusMessage('Project roll sent to chat for approval.');
            this.currentRollQueue = [];
            this.updateQueueDisplay();
            this.setProjectMode('inactive');
        } catch (error) {
            console.error('Error completing project roll:', error);
            this.updateProjectStatusMessage('There was a problem rolling the dice. Please try again.');
        }
    }

    addToQueue(item) {
        if (this.projectState.mode === 'selecting') {
            return;
        }

        if (this.projectState.mode === 'ready' && this.projectBaseQueue.length > 0) {
            this.projectExtraQueue.push(item);
            this.currentRollQueue = [...this.projectBaseQueue, ...this.projectRetainerQueue, ...this.projectExtraQueue];
        } else {
            this.currentRollQueue.push(item);
        }
        this.updateQueueDisplay();
    }

    updateQueueDisplay() {
        const displayText = this.currentRollQueue.length === 0
            ? '(nothing queued)'
            : this.currentRollQueue.join(' ');

        this.queueDisplays.forEach((element) => {
            if (!element) {
                return;
            }
            element.textContent = displayText;
            element.classList.toggle('dice-queue-display--empty', this.currentRollQueue.length === 0);
        });

        this.updateProjectRollButtonState();
    }

    resetResultDisplays() {
        this.resultDisplays.forEach(({ total, detail }) => {
            if (total) {
                total.textContent = '\u2014';
            }
            if (detail) {
                detail.textContent = '';
                detail.style.display = 'none';
            }
        });
        this.resultContainers.forEach((container) => {
            if (container) {
                container.style.display = 'none';
            }
        });
    }

    clearQueue() {
        if (this.projectState.mode === 'ready' && this.projectBaseQueue.length > 0) {
            if (this.projectExtraQueue.length > 0) {
                this.projectExtraQueue = [];
                this.currentRollQueue = [...this.projectBaseQueue, ...this.projectRetainerQueue];
            } else {
                this.projectBaseQueue = [];
                this.projectExtraQueue = [];
                this.projectRetainerQueue = [];
                this.currentRollQueue = [];
            }
        } else {
            this.projectBaseQueue = [];
            this.projectExtraQueue = [];
            this.projectRetainerQueue = [];
            this.currentRollQueue = [];
        }
        this.updateQueueDisplay();
        this.resetResultDisplays();
    }

    updateProjectRollButtonState() {
        if (!this.projectReadyRollButton) {
            return;
        }

        const manualReady = this.projectManualInput
            && this.projectManualInput.value.trim() !== '';

        this.projectReadyRollButton.classList.toggle('dice-project-roll-btn--manual-ready', manualReady);
        this.projectReadyRollButton.disabled = this.calendarRoll?.blocked ?? false;
        this.projectReadyRollButton.removeAttribute('aria-disabled');
    }

    toggleAdvantage() {
        this.advantageEnabled = !this.advantageEnabled;

        this.advantageToggleButtons.forEach((button) => {
            if (!button) {
                return;
            }
            button.classList.toggle('dice-advantage-toggle--active', this.advantageEnabled);
            button.textContent = this.advantageEnabled ? 'Advantage: On' : 'Advantage: Off';
            button.setAttribute('aria-pressed', this.advantageEnabled ? 'true' : 'false');
        });
    }

    calculateRoll() {
        if (this.currentRollQueue.length === 0) {
            this.resetResultDisplays();
            this.resultDisplays.forEach(({ total, detail }) => {
                if (total) {
                    total.textContent = 'Result: -';
                }
                if (detail) {
                    detail.textContent = 'Add dice to the queue before rolling.';
                    detail.style.display = 'block';
                }
            });
            return;
        }

        try {
            const rollResult = this.resolveCurrentRollResult();
            if (!rollResult) {
                return;
            }

            this.updateResultDisplay(rollResult);
            const publishPromise = this.publishRollToChat('dice_roll', rollResult);
            if (publishPromise) {
                if (window.UIKit) {
                    window.UIKit.setLoading(this.rollButton, true, 'Sending…');
                }
                publishPromise
                    .then(() => {
                        if (window.UIKit) {
                            window.UIKit.toast('Roll sent to chat', 'success');
                        }
                    })
                    .catch(() => {})
                    .finally(() => {
                        if (window.UIKit) {
                            window.UIKit.setLoading(this.rollButton, false);
                        }
                    });
            }
            this.currentRollQueue = [];
            this.updateQueueDisplay();
        } catch (error) {
            console.error('Error rolling dice:', error);
            this.resetResultDisplays();
        }
    }

    resolveCurrentRollResult() {
        // For project rolls with advantage, retainer dice should NOT be rolled twice
        // Only the base (non-retainer) dice get rolled twice for advantage
        const isProjectRollWithRetainers = this.projectState.mode === 'ready' && this.projectRetainerQueue.length > 0;

        if (!this.advantageEnabled || !isProjectRollWithRetainers) {
            // Standard behavior: roll everything, with advantage rolling twice if enabled
            const baseRoll = this.performRoll();
            if (!baseRoll) {
                return null;
            }

            if (!this.advantageEnabled) {
                baseRoll.advantage = { active: false };
                return baseRoll;
            }

            const secondRoll = this.performRoll();
            if (!secondRoll) {
                baseRoll.advantage = { active: false };
                return baseRoll;
            }

            const attempts = [baseRoll, secondRoll];
            const keptIndex = attempts[0].total >= attempts[1].total ? 0 : 1;
            const keptRoll = {
                ...attempts[keptIndex],
                components: Array.isArray(attempts[keptIndex].components)
                    ? [...attempts[keptIndex].components]
                    : attempts[keptIndex].components,
                breakdown: Array.isArray(attempts[keptIndex].breakdown)
                    ? attempts[keptIndex].breakdown.map((entry) => {
                        if (!entry || typeof entry !== 'object') {
                            return entry;
                        }
                        const cloned = { ...entry };
                        if (Array.isArray(entry.rolls)) {
                            cloned.rolls = [...entry.rolls];
                        }
                        return cloned;
                    })
                    : attempts[keptIndex].breakdown
            };

            keptRoll.advantage = {
                active: true,
                keptIndex,
                attempts: attempts.map((roll, index) => ({
                    index,
                    total: roll.total,
                    expression: roll.expression
                }))
            };

            return keptRoll;
        }

        // Special handling for project rolls with advantage + retainers:
        // Roll base dice (non-retainer) twice for advantage, roll retainer dice only once
        const nonRetainerQueue = [...this.projectBaseQueue, ...this.projectExtraQueue];
        const retainerQueue = [...this.projectRetainerQueue];

        // Roll non-retainer dice twice and take the higher
        const firstNonRetainerRoll = this.performRollOnQueue(nonRetainerQueue);
        const secondNonRetainerRoll = this.performRollOnQueue(nonRetainerQueue);

        if (!firstNonRetainerRoll || !secondNonRetainerRoll) {
            // Fallback to standard roll if something fails
            const fallbackRoll = this.performRoll();
            if (fallbackRoll) {
                fallbackRoll.advantage = { active: false };
            }
            return fallbackRoll;
        }

        const nonRetainerAttempts = [firstNonRetainerRoll, secondNonRetainerRoll];
        const keptNonRetainerIndex = nonRetainerAttempts[0].total >= nonRetainerAttempts[1].total ? 0 : 1;
        const keptNonRetainerRoll = nonRetainerAttempts[keptNonRetainerIndex];

        // Roll retainer dice only once (no advantage)
        const retainerRoll = this.performRollOnQueue(retainerQueue);

        // Combine the results
        const combinedTotal = keptNonRetainerRoll.total + (retainerRoll ? retainerRoll.total : 0);
        const combinedComponents = [...keptNonRetainerRoll.components];
        const combinedBreakdown = keptNonRetainerRoll.breakdown.map((entry) => {
            if (!entry || typeof entry !== 'object') {
                return entry;
            }
            const cloned = { ...entry };
            if (Array.isArray(entry.rolls)) {
                cloned.rolls = [...entry.rolls];
            }
            return cloned;
        });

        if (retainerRoll) {
            combinedComponents.push(...retainerRoll.components);
            combinedBreakdown.push(...retainerRoll.breakdown);
        }

        return {
            total: combinedTotal,
            components: combinedComponents,
            breakdown: combinedBreakdown,
            expression: combinedComponents.join(' '),
            advantage: {
                active: true,
                keptIndex: keptNonRetainerIndex,
                retainerDiceNotAffected: true,
                attempts: nonRetainerAttempts.map((roll, index) => ({
                    index,
                    total: roll.total,
                    expression: roll.expression
                }))
            }
        };
    }

    performRollOnQueue(queue) {
        if (!queue || queue.length === 0) {
            return { total: 0, components: [], breakdown: [], expression: '' };
        }

        const components = [...queue];
        const breakdown = [];
        let totalResult = 0;

        for (const item of components) {
            if (typeof item !== 'string' || item.trim() === '') {
                continue;
            }

            if (/^[+-]\d+$/.test(item.trim())) {
                const modifierValue = parseInt(item, 10);
                totalResult += modifierValue;
                breakdown.push({
                    type: 'modifier',
                    notation: item.trim(),
                    value: modifierValue
                });
            } else {
                const { result, detail } = this.parseAndRollDice(item.trim());
                const rolls = Array.isArray(detail) ? detail.map((roll) => parseInt(roll, 10)) : [];
                totalResult += result;
                breakdown.push({
                    type: 'dice',
                    notation: item.trim(),
                    rolls,
                    total: result
                });
            }
        }

        return {
            total: totalResult,
            components,
            breakdown,
            expression: components.join(' ')
        };
    }

    performRoll() {
        if (this.currentRollQueue.length === 0) {
            return null;
        }

        const components = [...this.currentRollQueue];
        const breakdown = [];
        let totalResult = 0;

        for (const item of components) {
            if (typeof item !== 'string' || item.trim() === '') {
                continue;
            }

            if (/^[+-]\d+$/.test(item.trim())) {
                const modifierValue = parseInt(item, 10);
                totalResult += modifierValue;
                breakdown.push({
                    type: 'modifier',
                    notation: item.trim(),
                    value: modifierValue
                });
            } else {
                const { result, detail } = this.parseAndRollDice(item.trim());
                const rolls = Array.isArray(detail) ? detail.map((roll) => parseInt(roll, 10)) : [];
                totalResult += result;
                breakdown.push({
                    type: 'dice',
                    notation: item.trim(),
                    rolls,
                    total: result
                });
            }
        }

        return {
            total: totalResult,
            components,
            breakdown,
            expression: components.join(' ')
        };
    }

    parseAndRollDice(diceNotation) {
        const pattern = /^(\d+)d(\d+)$/;
        const match = diceNotation.match(pattern);

        if (!match) {
            throw new Error(`Invalid dice notation: ${diceNotation}`);
        }

        const numDice = parseInt(match[1], 10);
        const dieSize = parseInt(match[2], 10);

        const rolls = [];
        for (let i = 0; i < numDice; i += 1) {
            rolls.push(Math.floor(Math.random() * dieSize) + 1);
        }

        const total = rolls.reduce((sum, roll) => sum + roll, 0);
        return { result: total, detail: rolls };
    }

    createResultRow({ label, value, kept = false }) {
        const row = document.createElement('div');
        row.className = kept ? 'dice-result-row dice-result-row--kept' : 'dice-result-row';

        const labelEl = document.createElement('span');
        labelEl.className = 'dice-result-row__label';
        labelEl.textContent = kept ? `${label} (kept)` : label;
        row.appendChild(labelEl);

        const valueEl = document.createElement('span');
        valueEl.className = 'dice-result-row__value';
        valueEl.textContent = value;
        row.appendChild(valueEl);

        return row;
    }

    updateResultDisplay(rollResult) {
        if (!rollResult) {
            return;
        }

        const isManual = rollResult.manualEntry && rollResult.manualEntry.active;
        const hasAdvantage = rollResult.advantage && rollResult.advantage.active;
        const resultLabel = isManual
            ? 'Manual Result'
            : hasAdvantage
                ? 'Result (Advantage)'
                : 'Result';

        const detailRows = [];
        if (hasAdvantage) {
            const attempts = Array.isArray(rollResult.advantage.attempts)
                ? rollResult.advantage.attempts
                : [];
            const keptIndex = typeof rollResult.advantage.keptIndex === 'number'
                ? rollResult.advantage.keptIndex
                : 0;

            if (attempts.length > 0) {
                attempts.forEach((attempt, index) => {
                    const total = typeof attempt.total === 'number' ? attempt.total : '?';
                    detailRows.push({
                        label: `Roll #${index + 1}`,
                        value: `${total}`,
                        kept: index === keptIndex
                    });
                });
                detailRows.push({ label: 'Kept', value: `Roll #${keptIndex + 1}` });
            } else {
                detailRows.push({ label: 'Advantage', value: 'best of two kept' });
            }
        }

        if (isManual) {
            const manualValue = rollResult.manualEntry && typeof rollResult.manualEntry.value !== 'undefined'
                ? rollResult.manualEntry.value
                : rollResult.total;
            detailRows.push({ label: 'Manual entry', value: `${manualValue}` });
        }

        if (Array.isArray(rollResult.breakdown)) {
            rollResult.breakdown.forEach((entry) => {
                if (!entry) {
                    return;
                }
                if (entry.type === 'dice') {
                    const notation = entry.notation || 'Dice';
                    const rolls = Array.isArray(entry.rolls) ? entry.rolls.join(', ') : '';
                    detailRows.push({ label: notation, value: rolls });
                } else if (entry.type === 'modifier') {
                    detailRows.push({
                        label: 'Modifier',
                        value: entry.notation || `${entry.value >= 0 ? '+' : ''}${entry.value}`
                    });
                }
            });
        }

        this.resultDisplays.forEach(({ total, detail }) => {
            if (total) {
                total.textContent = `${resultLabel}: ${rollResult.total}`;
            }
            if (detail) {
                detail.textContent = '';
                if (detailRows.length > 0) {
                    detailRows.forEach((row) => {
                        detail.appendChild(this.createResultRow(row));
                    });
                    detail.style.display = 'flex';
                } else {
                    detail.style.display = 'none';
                }
            }
        });

        this.resultContainers.forEach((container) => {
            if (container) {
                container.style.display = '';
            }
        });
    }

    publishRollToChat(type, rollResult, extraPayload = {}, callbacks = {}) {
        if (!rollResult || !window.dashboardChat || typeof window.dashboardChat.sendMessage !== 'function') {
            return null;
        }

        const payload = Object.assign({}, rollResult, extraPayload);
        if (type === 'project_roll' && !payload.status) {
            payload.status = 'pending';
        }

        const expression = rollResult.expression || (Array.isArray(rollResult.components) ? rollResult.components.join(' ') : '');
        const descriptor = rollResult.manualEntry && rollResult.manualEntry.active
            ? ' (Manual)'
            : rollResult.advantage && rollResult.advantage.active
                ? ' (Advantage)'
                : '';
        const fallbackMessage = type === 'project_roll' && payload.projectName
            ? `Project roll for ${payload.projectName}${descriptor}: ${rollResult.total}`
            : `Dice roll${descriptor} (${expression}): ${rollResult.total}`;

        const maybePromise = window.dashboardChat.sendMessage({
            message: fallbackMessage,
            type,
            payload,
            onError: callbacks.onError
        });

        if (maybePromise && typeof maybePromise.then === 'function') {
            maybePromise.catch(() => {});
            return maybePromise;
        }

        return Promise.resolve(maybePromise);
    }

    focusProjectsSection() {
        if (typeof window.switchSection === 'function') {
            const maybePromise = window.switchSection('projects');
            if (maybePromise && typeof maybePromise.catch === 'function') {
                maybePromise.catch((error) => {
                    console.error('Failed to switch to projects section:', error);
                });
            }
        }
    }

    positionDiceModalForProjectRoll() {
        if (!this.modal) {
            return;
        }

        const projectsSection = document.getElementById('projects-section');
        if (!projectsSection) {
            return;
        }

        const projectsRect = projectsSection.getBoundingClientRect();
        const modalRect = this.modal.getBoundingClientRect();

        const desiredLeft = Math.max(projectsRect.right + 16, 0);
        const desiredTop = Math.max(projectsRect.top, 16);

        const { left, top } = this.constrainPosition(desiredLeft, desiredTop, modalRect.width, modalRect.height);
        this.modal.style.left = `${left}px`;
        this.modal.style.top = `${top}px`;
        this.lastPosition = { left, top };
        this.hasCustomPosition = true;
    }

    startDrag(event) {
        if (!this.modal || (event.button !== undefined && event.button !== 0)) {
            return;
        }

        if (event.target.closest('.dice-modal-close')) {
            return;
        }

        const rect = this.modal.getBoundingClientRect();
        this.dragState.active = true;
        this.dragState.offsetX = event.clientX - rect.left;
        this.dragState.offsetY = event.clientY - rect.top;

        this.modal.classList.add('dice-modal--dragging');

        document.addEventListener('pointermove', this.handlePointerMove);
        document.addEventListener('pointerup', this.handlePointerUp);

        event.preventDefault();
    }

    onPointerMove(event) {
        if (!this.modal || !this.dragState.active) {
            return;
        }

        const proposedLeft = event.clientX - this.dragState.offsetX;
        const proposedTop = event.clientY - this.dragState.offsetY;
        const { left, top } = this.constrainPosition(proposedLeft, proposedTop);

        this.modal.style.left = `${left}px`;
        this.modal.style.top = `${top}px`;
        this.lastPosition = { left, top };
        this.hasCustomPosition = true;
    }

    onPointerUp() {
        if (!this.dragState.active) {
            return;
        }

        this.dragState.active = false;
        if (this.modal) {
            this.modal.classList.remove('dice-modal--dragging');
        }

        document.removeEventListener('pointermove', this.handlePointerMove);
        document.removeEventListener('pointerup', this.handlePointerUp);
    }

    centerModal() {
        if (!this.modal) {
            return;
        }

        const rect = this.modal.getBoundingClientRect();
        const desiredLeft = (window.innerWidth - rect.width) / 2;
        const desiredTop = (window.innerHeight - rect.height) / 2;
        const { left, top } = this.constrainPosition(desiredLeft, desiredTop, rect.width, rect.height);

        this.modal.style.left = `${left}px`;
        this.modal.style.top = `${top}px`;
        this.lastPosition = { left, top };
        this.hasCustomPosition = false;
    }

    applyLastPosition() {
        if (!this.modal || !this.lastPosition) {
            return;
        }

        const { left, top } = this.constrainPosition(this.lastPosition.left, this.lastPosition.top);
        this.modal.style.left = `${left}px`;
        this.modal.style.top = `${top}px`;
        this.lastPosition = { left, top };
    }

    keepModalInBounds() {
        if (!this.modal) {
            return;
        }

        const currentLeft = parseFloat(this.modal.style.left) || 0;
        const currentTop = parseFloat(this.modal.style.top) || 0;
        const { left, top } = this.constrainPosition(currentLeft, currentTop);

        this.modal.style.left = `${left}px`;
        this.modal.style.top = `${top}px`;
        this.lastPosition = { left, top };
    }

    getChatPanelReservedWidth() {
        if (!document.body || !document.body.classList.contains('chat-panel-is-open')) {
            return 0;
        }

        const styles = window.getComputedStyle(document.body);
        const width = parseFloat(styles.getPropertyValue('--chat-panel-width')) || 360;
        const offset = parseFloat(styles.getPropertyValue('--chat-panel-offset')) || 20;
        return width + offset + 8;
    }

    constrainPosition(left, top, widthOverride = null, heightOverride = null) {
        if (!this.modal) {
            return { left, top };
        }

        const modalWidth = widthOverride || this.modal.offsetWidth;
        const modalHeight = heightOverride || this.modal.offsetHeight;

        // On the board: not under the chat, the Table's drawers or the bars across the top (vtt popup-spot.js).
        const board = window.vttPopupSpot?.area?.();
        if (board) {
            const maxBoardLeft = Math.max(board.coveredLeft, board.right - modalWidth);
            const maxBoardTop = Math.max(board.top, board.bottom - modalHeight);
            return {
                left: Math.min(Math.max(left, board.coveredLeft), maxBoardLeft),
                top: Math.min(Math.max(top, board.top), maxBoardTop)
            };
        }

        const reservedRight = this.getChatPanelReservedWidth();
        const maxLeft = Math.max(window.innerWidth - reservedRight - modalWidth, 0);
        const maxTop = Math.max(window.innerHeight - modalHeight, 0);

        return {
            left: Math.min(Math.max(left, 0), maxLeft),
            top: Math.min(Math.max(top, 0), maxTop)
        };
    }
}

window.addEventListener('DOMContentLoaded', () => {
    window.dashboardDiceRoller = new DashboardDiceRoller('dice-roller-btn');
});
