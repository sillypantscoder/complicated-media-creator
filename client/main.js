const CANVAS_OFFSET = document.querySelector("#palette")?.getBoundingClientRect().width ?? 0;

class Viewport {
	constructor() {
		this.x = 0;
		this.y = 0;
		this.zoom = 1;
	}
	/**
	 * @param {Point} pos
	 */
	screenPosToStagePos(pos) {
		var realPos = { x: (pos.x - this.x) / this.zoom, y: (pos.y - this.y) / this.zoom }
		return realPos
	}
	/**
	 * @param {Point} pos
	 */
	stagePosToScreenPos(pos) {
		var realPos = { x: (pos.x * this.zoom) + this.x, y: (pos.y * this.zoom) + this.y }
		return realPos
	}
	/**
	 * @param {Point} origin
	 * @param {number} amount
	 */
	zoomView(origin, amount) {
		this.x += ((this.x - origin.x) * amount) + (origin.x - this.x)
		this.y += ((this.y - origin.y) * amount) + (origin.y - this.y)
		this.zoom *= amount
	}
}
class Connection {
	/**
	 * @param {MediaOperatorInstance<?, ?, ?>} sourceOp
	 * @param {number} sourceOutputIdx
	 * @param {MediaOperatorInstance<?, ?, ?>} destOp
	 * @param {number} destInputIdx
	 */
	constructor(sourceOp, sourceOutputIdx, destOp, destInputIdx) {
		this.sourceOp = sourceOp;
		this.sourceOutputIdx = sourceOutputIdx;
		this.destOp = destOp;
		this.destInputIdx = destInputIdx;
		this.element = document.createElementNS("http://www.w3.org/2000/svg", "path");
		this.element.setAttribute("fill", "none");
		this.element.setAttribute("stroke", "white");
		this.element.setAttribute("stroke-linecap", "round");
	}
	/**
	 * @param {number} zoom
	 * @param {Point} sourcePos
	 * @param {Point} destPos
	 */
	static getPath(zoom, sourcePos, destPos) {
		// Find path points
		let lineDist = dist(sourcePos, destPos);
		let ctrlPointDist = Math.min(100 * zoom, lineDist/2);
		let p1 = [sourcePos.x, sourcePos.y];
		let p2 = [sourcePos.x, sourcePos.y + ctrlPointDist];
		let p3 = [destPos.x, destPos.y - ctrlPointDist];
		let p4 = [destPos.x, destPos.y];
		// Generate path
		let path = `M ${p1[0]} ${p1[1]} C ${p2[0]} ${p2[1]} ${p3[0]} ${p3[1]} ${p4[0]} ${p4[1]}`;
		return path;
	}
	/**
	 * @param {Viewport} viewport
	 */
	updateElement(viewport) {
		let sourcePosRect = (this.sourceOp.element.outputContainer.children[this.sourceOutputIdx] ?? this.sourceOp.element.outputContainer).getBoundingClientRect();
		let sourcePos = { x: sourcePosRect.left+(sourcePosRect.width/2)-CANVAS_OFFSET, y: sourcePosRect.bottom };
		let destPosRect = (this.destOp.element.inputContainer.children[this.destInputIdx] ?? this.destOp.element.inputContainer).getBoundingClientRect();
		let destPos = { x: destPosRect.left+(destPosRect.width/2)-CANVAS_OFFSET, y: destPosRect.top };
		this.element.setAttribute("d", Connection.getPath(viewport.zoom, sourcePos, destPos));
		this.element.setAttribute("stroke-width", String(3 * viewport.zoom));
		if (this.checkValid()) {
			if (this.element.getAttribute("stroke")=="red") this.element.setAttribute("stroke", "white");
		} else {
			if (this.element.getAttribute("stroke")=="white") this.element.setAttribute("stroke", "red");
		}
	}
	/** @returns {boolean} */
	checkValid() {
		let srcType = this.sourceOp.currentState.outputs[this.sourceOutputIdx].type;
		let destType = this.destOp.currentState.inputs.getInputTypes()[this.destInputIdx];
		return srcType.equals(destType);
	}
	getValue() {
		let output = this.sourceOp.currentState.outputs[this.sourceOutputIdx];
		if (output.needsUpdate) return null;
		return output.currentValue;
	}
	/** @param {MediaOperatorInstance<?, ?, ?>[]} opList */
	save(opList) {
		return { s: opList.indexOf(this.sourceOp), si: this.sourceOutputIdx, d: opList.indexOf(this.destOp), di: this.destInputIdx };
	}
}
class MediaCreatorApp {
	constructor() {
		this.viewport = new Viewport();
		/** @type {TrackedTouch[]} */
		this.touches = [];
		this.backgroundSVG = document.body.querySelector("#canvasBackgroundSVG") ?? (() => {
			console.error("MISSING BACKGROUND SVG");
			return document.createElementNS("http://www.w3.org/2000/svg", "svg")
		})();
		this.viewport_x_indicator = this.backgroundSVG.appendChild(document.createElementNS("http://www.w3.org/2000/svg", "path"));
		this.viewport_x_indicator.setAttribute("fill", "none");
		this.viewport_x_indicator.setAttribute("stroke", "#444");
		this.viewport_x_indicator.setAttribute("stroke-width", "8");
		this.viewport_y_indicator = this.backgroundSVG.appendChild(document.createElementNS("http://www.w3.org/2000/svg", "path"));
		this.viewport_y_indicator.setAttribute("fill", "none");
		this.viewport_y_indicator.setAttribute("stroke", "#444");
		this.viewport_y_indicator.setAttribute("stroke-width", "8");
		this.run_all_btn = (() => {
			let e = document.createElement("div");
			e.innerHTML = `<button class="theme-btn" style="background: #EEE; font-size: 0.875em;"><svg style="width: 1.5em;" xmlns="http://www.w3.org/2000/svg" viewBox="0 0 20 20"><circle cx="10" cy="10" r="7" fill="#22F"></circle><g><rect x="8.5" y="1" width="3" height="18" fill="#22F" id="bar9795233428324333"></rect><use href="#bar9795233428324333" style="transform-origin: center; transform: rotate(45deg);"></use><use href="#bar9795233428324333" style="transform-origin: center; transform: rotate(90deg);"></use><use href="#bar9795233428324333" style="transform-origin: center; transform: rotate(135deg);"></use></g><path d="M 8 6 L 8 14 L 13 10 Z" fill="#EEE"></path></svg><span style="display: inline-block; vertical-align: middle; color: #22F; font-weight: bold; transform: scaleX(0.75); margin: 0 -0.25em;">ALL</span></button>`;
			e.children[0].addEventListener("click", () => this.runAllOutputs());
			return e;
		})();
		/** @type {{ config: ?, operator: MediaOperatorDefinition<?, ?, ?> }[]} */
		this.all_palette_items = [];
		/** @type {OperatorSerializer<?, ?>[]} */
		this.operator_serializers = [];
		/** @type {((file: File, probeResult: null | { duration: number, streams: FFmpegStreamDef[] }) => Progress<MediaValue<?>> | null)[]} */
		this.upload_handlers = [];
		/** @type {Map<string, { new (...args: ?): MediaType, fromJSON: (data: JSONValue) => MediaType }>} */
		this.media_type_ids = new Map();
		/** @type {JSONValue[]} */
		this.undo_stack = [];
		/** @type {JSONValue[]} */
		this.redo_stack = [];
		// Project:
		/** @type {MediaOperatorInstance<?, ?, ?>[]} */
		this.operators = [];
		/** @type {Connection[]} */
		this.connections = [];
		/** @type {null | { task: CMCTask<?>, startTime: number, element: HTMLElement, queue: CMCTask<?>[] }} */
		this.currentTask = null;
		this.undo_stack.push(this.save());
	}
	// EDITING
	/** @param {MediaOperatorInstance<?, ?, ?>} operator */
	addOperator(operator) {
		this.operators.push(operator);
		document.body.querySelector("#mainContainer")?.appendChild(operator.element.parent);
		operator.updateElementPreviewAndInputs();
		operator.updateElementOutputs();
		operator.updateElementPos();
		this.updateRunAllButton();
	}
	/** @param {MediaOperatorInstance<?, ?, ?>} operator */
	removeOperator(operator) {
		this.connections.filter((v) => v.destOp == operator).forEach((v) => {
			// was connected to input of `operator`
			this.removeConnection(v);
		});
		this.connections.filter((v) => v.sourceOp == operator).forEach((v) => {
			// was connected to output of `operator`
			this.removeConnection(v);
		});
		if (this.operators.includes(operator)) this.operators.splice(this.operators.indexOf(operator), 1);
		operator.element.parent.remove();
		this.updateRunAllButton();
	}
	/** @param {Connection} connection */
	addConnection(connection, suppressOnConfigUpdated = false) {
		this.connections.push(connection);
		this.backgroundSVG.appendChild(connection.element);
		connection.updateElement(this.viewport);
		if (!suppressOnConfigUpdated) this.onInputConfigUpdated(connection.destOp);
		else connection.destOp.updateElementOutputs();
		this.updateRunAllButton();
	}
	/** @param {Connection} connection */
	removeConnection(connection, suppressOnDetached = false) {
		if (this.connections.includes(connection)) this.connections.splice(this.connections.indexOf(connection), 1);
		connection.element.remove();
		if (!suppressOnDetached) this.onDetached(connection.destOp, connection.destInputIdx);
		else this.onInputConfigUpdated(connection.destOp);
		this.updateRunAllButton();
	}
	addDragAndDropEventListeners() {
		window.addEventListener("dragover", (e) => e.preventDefault());
		window.addEventListener("drop", (e) => (e.preventDefault(), [...e.dataTransfer?.files ?? []]).forEach((f) => this.requestTask(new UploadFileTask(this, f))));
	}
	afterAction() {
		this.undo_stack.push(this.save());
		this.redo_stack = [];
	}
	undo() {
		this.undo_stack.pop();
		let newState = this.undo_stack.at(-1);
		if (newState == undefined) return this.undo_stack.push(this.save());
		this.redo_stack.push(this.save());
		this.load(newState);
	}
	redo() {
		let newState = this.redo_stack.pop();
		if (newState == undefined) return;
		this.undo_stack.push(newState);
		this.load(newState);
	}
	addShortcutKeysEventListeners() {
		window.addEventListener("keydown", (e) => {
			if (e.ctrlKey && e.key == "z") this.undo();
			if (e.ctrlKey && (e.key == "y" || e.key == "Z")) this.redo();
		});
	}
	// EDITING CALLBACKS
	/**
	 * @template {Object} T
	 * @template {Object} V
	 * @param {{ config: T, rawSetupResult: V, operator: MediaOperatorDefinition<T, V, ?> }} provider
	 */
	addPaletteItem(provider) {
		this.all_palette_items.push(provider);
		// add to palette
		let element = new MediaOperatorInstance(this, { x: 0, y: 0 }, provider.operator, provider.config).createPalettePreviewElement();
		document.querySelector("#palette")?.appendChild(element);
	}
	/**
	 * @param {string} operatorID
	 * @param {(config: JSONValue, inputTypes: MediaType[], newIdx: number | null, newType: MediaType) => (null | { operator: MediaOperatorDefinition<?, ?, ?>, config: Object, inputConfig: JSONValue })} adapter
	 */
	registerCustomAdapter(operatorID, adapter, tries = 0) {
		let operator = this.operator_serializers.find((v) => v.id == operatorID)?.operator;
		if (operator == undefined) {
			if (tries > 100) throw new Error("Can't find operator: " + JSON.stringify(operatorID));
			else return requestAnimationFrame(() => this.registerCustomAdapter(operatorID, adapter, tries+1));
		}
		operator.customAdapters.push(adapter);
	}
	updateViewport() {
		this.operators.forEach((v) => v.updateElementPos());
		this.connections.forEach((v) => v.updateElement(this.viewport));
		// origin indicators
		this.viewport_x_indicator.setAttribute("d", `M ${this.viewport.x} 0 L ${this.viewport.x} ${window.innerHeight}`);
		this.viewport_y_indicator.setAttribute("d", `M 0 ${this.viewport.y} L ${window.innerWidth} ${this.viewport.y}`);
		// run all button
		this.updateRunAllButton();
	}
	updateRunAllButton() {
		let newVisibility = this.currentTask == null &&
			this.operators.some((v) => v.currentState.outputs.some((w, i) => w.needsUpdate && !this.hasTaskWhere((t) => t instanceof UpdateOutputValueTask, (t) => t.operator == v && t.outputNo == i))) &&
			this.connections.every((v) => v.checkValid());
		if (this.run_all_btn.isConnected) {
			if (newVisibility == false) this.run_all_btn.remove();
		} else {
			if (newVisibility == true) document.querySelector("footer")?.appendChild(this.run_all_btn);
		}
	}
	/**
	 * @param {MediaOperatorInstance<?, ?, ?>} srcOp
	 * @param {number} srcIdx
	 * @param {MediaOperatorInstance<?, ?, ?>} destOp
	 * @param {number | null} destIdx
	 */
	tryCreateConnection(srcOp, srcIdx, destOp, destIdx) {
		let srcType = srcOp.currentState.outputs[srcIdx].type;
		if (destIdx == null) {
			let result = destOp.tryAttachAnywhere(srcType);
			if (result == false) return false;
			destIdx = result;
		} else {
			let result = destOp.tryAttachHere(destIdx, srcType);
			if (result == false) return false;
		}
		// remove other connections on dest
		for (let c of [...this.connections]) {
			if (c.destOp == destOp && c.destInputIdx == destIdx) {
				this.removeConnection(c, true);
			}
		}
		// create new connection
		let connection = new Connection(srcOp, srcIdx, destOp, destIdx);
		this.addConnection(connection);
		this.afterAction();
		return true;
	}
	/**
	 * @param {MediaOperatorInstance<?, ?, ?>} operator
	 * @param {number} targetIdx
	 */
	onDetached(operator, targetIdx) {
		let result = operator.currentState.inputs.afterDetach(targetIdx);
		if (result.type == "removeInput") {
			// shift all succeeding inputs back by 1
			this.connections.filter((v) => v.destOp == operator && v.destInputIdx >= result.index).forEach((v) => {
				v.destInputIdx -= 1;
			});
		}
		this.onInputConfigUpdated(operator);
	}
	/**
	 * @template {Object} T
	 * @param {MediaOperatorInstance<?, ?, ?>} oldOperator
	 * @param {MediaOperatorDefinition<T, ?, ?>} newOperator
	 * @param {T} config
	 * @param {JSONValue} inputConfig
	 */
	replaceOperator(oldOperator, newOperator, config, inputConfig) {
		let op = new MediaOperatorInstance(this, Object.assign({}, oldOperator.pos), newOperator, config);
		op.setCurrentState(config, inputConfig);
		// replace oldOperator with op in all connections
		this.connections.forEach((v) => {
			if (v.sourceOp == oldOperator) v.sourceOp = op;
			if (v.destOp == oldOperator) v.destOp = op;
		});
		// remove old operator from list
		this.operators.splice(this.operators.indexOf(oldOperator), 1);
		oldOperator.element.parent.remove();
		// add new operator
		this.addOperator(op);
		return op;
	}
	/**
	 * @param {MediaOperatorInstance<?, ?, ?>} operator
	 * @param {number} outputIdx
	 */
	onOutputValueUpdated(operator, outputIdx) {
		/** @type {Set<MediaOperatorInstance<?, ?, ?>>} */
		let affectedOperators = new Set();
		this.connections.filter((v) => v.sourceOp == operator && v.sourceOutputIdx == outputIdx).forEach((v) => affectedOperators.add(v.destOp));
		for (let op of affectedOperators) {
			op.currentState.outputs.forEach((v, i) => {
				if (v.currentValue != null && v.needsUpdate == false) {
					v.needsUpdate = true;
					queueMicrotask(() => this.onOutputValueUpdated(op, i));
				}
			});
		}
		for (let op of [operator, ...affectedOperators]) op.updateElementOutputs();
		this.updateViewport();
	}
	/** @param {MediaOperatorInstance<?, ?, ?>} operator */
	onInputConfigUpdated(operator) {
		operator.setCurrentState(operator.currentState.config, operator.currentState.inputs.toJSON());
		// mark all outputs as needs update
		operator.currentState.outputs.forEach((v, i) => {
			if (v.currentValue != null && v.needsUpdate == false) {
				v.needsUpdate = true;
				queueMicrotask(() => this.onOutputValueUpdated(operator, i));
			}
		});
		operator.updateElementOutputs();
	}
	// TASKS
	/** @param {MediaOperatorInstance<?, ?, ?>} operator */
	getActualValuesForOperatorInputs(operator) {
		return operator.currentState.inputs.getInputTypes().map((v, i) => this.connections.find((w) => w.destOp == operator && w.destInputIdx == i && w.checkValid())?.getValue() ?? null);
	}
	/**
	 * @param {CMCTask<?>} task
	 */
	requestTask(task) {
		if (task.status != "not_started") throw new Error("Task is already started!");
		if (this.currentTask == null) {
			this.currentTask = {
				task,
				startTime: Date.now(),
				element: (() => {
					let e = document.createElement("div");
					document.querySelector("footer")?.appendChild(e);
					e.setAttribute("style", `display: flex;`);
					e.innerHTML = `<div style="display: flex; flex-direction: column; text-align: right;"><b>title</b><div></div></div><div class="progress-bar"></div>`;
					return e;
				})(),
				queue: []
			};
			this.advanceTask();
		} else {
			this.currentTask.queue.push(task);
			this.advanceTask();
		}
		task.onQueue();
		this.updateRunAllButton();
	}
	advanceTask() {
		if (this.currentTask == null) return;
		// update element
		this.currentTask.element.children[0].children[0].textContent = this.currentTask.task.getTitle();
		let dt = Date.now() - this.currentTask.startTime;
		let progress = this.currentTask.task.progress.progress;
		let eta_ms = (dt == 0 || progress == 0 || progress == 1) ? undefined : 1.5*dt*(1-progress)/progress;
		this.currentTask.element.children[0].children[1].innerHTML = `<span style="opacity: 0.75;">${this.currentTask.queue.length>0 ? `${this.currentTask.queue.length} queued - ` : ""}${eta_ms == undefined ? "" : `ETA ${Utils.formatDuration(Math.ceil(eta_ms/1000))} - `}</span>${Math.round(progress*1000)/10}%`;
		this.currentTask.element.children[1].setAttribute("style", `--progress: ${progress};`);
		// handle task
		if (this.currentTask.task.status == "not_started") {
			this.currentTask.task.start()
			this.currentTask.task.progress.onProgressUpdated.push((pv) => this.advanceTask());
			this.currentTask.task.progress.then(() => this.advanceTask());
		} else if (this.currentTask.task.status == "errored") {
			console.error("Task failed!");
		} else if (this.currentTask.task.status == "done") {
			let finishedTask = this.currentTask.task;
			if (this.currentTask.queue.length > 0) this.currentTask = {
				task: this.currentTask.queue[0],
				startTime: Date.now(),
				element: this.currentTask.element,
				queue: this.currentTask.queue.slice(1)
			}
			else {
				this.currentTask.element.remove();
				this.currentTask = null;
			}
			finishedTask.afterFinish();
			this.advanceTask();
		}
	}
	/**
	 * @template {CMCTask<?>} T
	 * @param {(t: CMCTask<?>) => t is T} typeMatcher
	 * @param {(t: T) => boolean} valueMatcher
	 */
	hasTaskWhere(typeMatcher, valueMatcher) {
		if (this.currentTask == null) return false;
		for (let task of [this.currentTask.task, ...this.currentTask.queue]) {
			if (typeMatcher(task) && valueMatcher(task)) {
				return true;
			}
		}
		return false;
	}
	runAllOutputs() {
		/** @type {MediaOperatorInstance<?, ?, ?>[]} */
		let operators = [];
		// Helper functions!
		/** @param {{ op: MediaOperatorInstance<?, ?, ?>, i: number }} output */
		const isOutputAvailableYet = (output) => {
			if (output.op.currentState.outputs[output.i].needsUpdate == false) return true;
			if (operators.some((v) => v == output.op)) return true;
			return false;
		}
		/** @param {{ op: MediaOperatorInstance<?, ?, ?>, i: number }} input */
		const isInputAvailableYet = (input) => {
			let connection = this.connections.find((v) => v.destOp == input.op && v.destInputIdx == input.i);
			if (connection == undefined) return false;
			return isOutputAvailableYet({ op: connection.sourceOp, i: connection.sourceOutputIdx });
		}
		/** @param {MediaOperatorInstance<?, ?, ?>} op */
		const canOperatorBeAdded = (op) => {
			for (let i = 0; i < op.currentState.inputs.getInputTypes().length; i++) {
				if (! isInputAvailableYet({ op, i })) return false;
			}
			return true;
		}
		// In each wave, find new operators whose inputs are all available
		let done = false;
		while (! done) {
			done = true;
			for (let op of this.operators) {
				if (operators.includes(op)) continue;
				if (canOperatorBeAdded(op)) {
					// add all outputs for this operator
					operators.push(op);
					done = false;
				}
			}
		}
		// Queue all outputs in order
		for (let op of operators) {
			for (let [i, v] of op.currentState.outputs.entries()) {
				if (v.needsUpdate) this.requestTask(new UpdateOutputValueTask(this, op, i));
			}
		}
	}
	// TOUCHES
	/**
	 * @param {Element | null} targetElement
	 * @returns {{ type: "none" } | { type: "operator", operator: MediaOperatorInstance<?, ?, ?> } | { type: "input" | "output", operator: MediaOperatorInstance<?, ?, ?>, idx: number }}
	 */
	collideElement(targetElement) {
		if (targetElement != null) {
			// Look for clicked operator
			for (let operator of this.operators) {
				for (let [idx, e] of [...operator.element.inputContainer.children].entries()) {
					if (e.contains(targetElement)) return { type: "input", operator, idx }
				}
				for (let [idx, e] of [...operator.element.outputContainer.children].entries()) {
					if (e.contains(targetElement)) return { type: "output", operator, idx }
				}
				if (operator.element.parent.contains(targetElement)) return { type: "operator", operator };
			}
		}
		return { type: "none" };
	}
	/**
	 * @param {TrackedTouch} touch
	 * @param {Element | null} targetElement
	 */
	getTouchMode(touch, targetElement) {
		// Collide with palette
		let palette = document.querySelector("#palette");
		if (palette?.contains(targetElement)) {
			for (let [i, c] of [...palette.children].entries()) {
				if (c.contains(targetElement)) {
					return new DragNewOperatorOutTouchMode(touch, this.all_palette_items[i]);
				}
			}
		}
		// Collide with main area
		let collideResult = this.collideElement(targetElement);
		if (collideResult.type == "operator") return new ClickOrMoveOperatorTouchMode(touch, collideResult.operator);
		if (collideResult.type == "input") return new DrawConnectionFromInputTouchMode(touch, collideResult.operator, collideResult.idx);
		if (collideResult.type == "output") return new DrawConnectionFromOutputTouchMode(touch, collideResult.operator, collideResult.idx);
		return new PanTouchMode(touch);
	}
	addMouseEventListeners() {
		// Get main element
		var mainContainer = document.querySelector("#mainContainerParent")
		if (mainContainer == null) throw new Error("Main container is missing!")
		if (! (mainContainer instanceof HTMLElement)) throw new Error("Main container is not HTML!")
		// Helper function to add and remove touches so the new list matches the provided list
		/** @param {TouchList} touchList */
		const handleTouchList = (touchList) => {
			// Check for new or updated touches
			for (var i = 0; i < touchList.length; i++) {
				// See if we already have this touch
				var touchID = touchList[i].identifier
				var idx = this.touches.findIndex((v) => v.id == touchID)
				if (idx == -1) {
					// New touch!
					let target = touchList[i].target;
					var touch = new TrackedTouch(this, { x: touchList[i].clientX - CANVAS_OFFSET, y: touchList[i].clientY }, target instanceof Element ? target : null, touchID)
					this.touches.push(touch);
				} else {
					// Update existing touch!
					this.touches[idx].updatePos({ x: touchList[i].clientX - CANVAS_OFFSET, y: touchList[i].clientY })
				}
			}
			// Check for old touches
			for (let t of [...this.touches]) {
				if (! [...touchList].some((v) => v.identifier == t.id)) {
					// Touch is no longer in provided list
					t.remove()
				}
			}
		};
		// Mouse Listeners
		mainContainer.addEventListener("mousedown", (e) => {
			this.touches.filter((v) => v.id == 0).forEach((v) => v.cancel());
			let target = e.target;
			this.touches.push(new TrackedTouch(this, { x: e.clientX - CANVAS_OFFSET, y: e.clientY }, target instanceof Element ? target : null, 0));
		});
		mainContainer.addEventListener("mousemove", (e) => {
			if (e.buttons > 0) {
				let pos = { x: e.clientX - CANVAS_OFFSET, y: e.clientY };
				this.touches.filter((v) => v.id == 0).forEach((v) => v.updatePos(pos));
			}
		});
		mainContainer.addEventListener("mouseup", (e) => {
			this.touches.filter((v) => v.id == 0).forEach((v) => v.remove());
			e.preventDefault();
		});
		mainContainer.addEventListener("contextmenu", (e) => {
			this.touches.filter((v) => v.id == 0).forEach((v) => v.cancel());
		});
		mainContainer.addEventListener("wheel", (e) => {
			this.viewport.zoomView({ x: e.clientX - CANVAS_OFFSET, y: e.clientY }, Math.pow(2, e.deltaY / -500));
			this.updateViewport();
		});
		// Touch Listeners
		let anyTouchEventHandler = (/** @type {TouchEvent} */ e) => { e.preventDefault(); handleTouchList(e.touches); return false; }
		mainContainer.addEventListener("touchstart", anyTouchEventHandler, true);
		mainContainer.addEventListener("touchmove", anyTouchEventHandler, true);
		mainContainer.addEventListener("touchcancel", anyTouchEventHandler, true);
		mainContainer.addEventListener("touchend", anyTouchEventHandler, true);
	}
	// SAVING/LOADING
	/**
	 * @template {Object} T
	 * @template {Object} V
	 * @template {MediaType[]} I
	 * @param {string} id
	 * @param {MediaOperatorDefinition<T, V, I>} operator
	 * @param {(config: T) => JSONValue} serializeConfig
	 * @param {(data: JSONValue) => T} deserializeConfig
	 */
	registerSerializer(id, operator, serializeConfig, deserializeConfig) {
		this.operator_serializers.push({ id, operator, serializeConfig, deserializeConfig });
	}
	/**
	 * @param {MediaType} type
	 * @returns {string | null}
	 */
	getTypeIDOfMediaType(type) {
		for (let entry of this.media_type_ids.entries()) {
			if (type instanceof entry[1]) return entry[0];
		}
		return null;
	}
	/** @returns {JSONValue} */
	save() {
		return {
			operators: this.operators.map((v) => v.save()),
			connections: this.connections.map((v) => v.save(this.operators))
		}
	}
	/** @param {JSONValue} data */
	load(data) {
		let loaded = Utils.obj(data, ["operators", "connections"])
		let operators = (loaded.operators instanceof Array) ? loaded.operators.map((v) => MediaOperatorInstance.load(this, v)) : die("Operators must be array");
		let connections = (loaded.connections instanceof Array) ? loaded.connections.map(Utils.bindObj(["s", "si", "d", "di"], (v) => new Connection(
			operators[typeof v.s == "number" ? v.s : die("connection parameter must be numeric")],
			typeof v.si == "number" ? v.si : die("connection parameter must be numeric"),
			operators[typeof v.d == "number" ? v.d : die("connection parameter must be numeric")],
			typeof v.di == "number" ? v.di : die("connection parameter must be numeric")
		))) : die("Connections must be array");
		// load validated data
		for (let c of [...this.connections]) this.removeConnection(c);
		for (let o of [...this.operators]) this.removeOperator(o);
		for (let o of operators) this.addOperator(o);
		for (let c of connections) this.addConnection(c, true);
	}
	downloadProject() {
		let mainSave = this.save();
		// Get all files to save
		/** @type {Set<string>} */
		let fileHashes = new Set();
		for (let op of this.operators) {
			if (op.operator == mo_file) {
				/** @type {MediaOperatorInstance<{ filename: string, valueHash: MediaValueHash<?> }, { value: MediaValue<?> }, ?>} */
				let _op = op;
				fileHashes.add(_op.currentState.config.valueHash.valueHash);
			}
			for (let o of op.currentState.outputs) {
				if (o.currentValue != null) {
					fileHashes.add(o.currentValue.valueHash);
				}
			}
		}
		// Zip
		let zip = new JSZip();
		zip.file("project.json", JSON.stringify(mainSave));
		for (let hash of fileHashes) {
			zip.file(hash + ".dat", BlobStore.get(hash));
		}
		zip.generateAsync({ type: "blob" }).then((blob) => {
			let url = URL.createObjectURL(blob);
			let a = document.createElement("a");
			a.href = url;
			a.download = "project.zip";
			a.click();
		});
	}
	/** @param {Blob} zipFile */
	async loadProjectFromFile(zipFile) {
		// Load files from zip
		try {
			var zip = await JSZip.loadAsync(zipFile);
		} catch {
			throw new Error("Error unpacking zip file");
		}
		/** @type {string | null} */
		let mainData = null;
		/** @type {Promise<?>[]} */
		let waitFor = [];
		zip.forEach((path, f) => {
			if (path == "project.json") waitFor.push(f.async("string").then((data) => mainData = data));
			else if (/^[0-9a-f]+\.dat$/.test(path)) waitFor.push(f.async("blob").then((blob) => BlobStore.save(blob)));
			else console.warn("Unexpected file in uploaded zip: " + JSON.stringify(path));
		});
		await Promise.all(waitFor);
		// Load main data
		if (mainData == null) throw new Error("Main data is missing in zip file!");
		this.load(JSON.parse(mainData));
		this.afterAction();
	}
	requestUploadProject() {
		let e = document.createElement("input");
		e.setAttribute("type", "file");
		e.click();
		e.addEventListener("input", () => {
			let file = e.files?.[0];
			if (file == undefined) return;
			this.loadProjectFromFile(file);
		});
	}
}
/** @template T */
class CMCTask {
	/** @param {MediaCreatorApp} app */
	constructor(app) {
		this.app = app;
		/** @type {Progress<null>} */
		this.progress = new Progress();
		/** @type {"not_started" | "running" | "errored" | "done"} */
		this.status = "not_started";
	}
	start() {
		this.status = "running";
		try {
			let p = this.run();
			this.progress.trackProgress(p);
			p.then((v) => {
				this.finish(v);
				this.status = "done";
				this.progress.setResult(null);
			});
			p.onCrash.push((reason, additionalInfo) => { this.status = "errored" });
		} catch (e) {
			this.progress.crash("Error during task initialization", { error: e });
			this.status = "errored";
		}
	}
	onQueue() {}
	/** @returns {string} */
	getTitle() { throw new Error("Cannot get title of base task"); }
	/** @returns {Progress<T>} */
	run() { throw new Error("Cannot run base task"); }
	/** @param {T} result */
	finish(result) { throw new Error("Cannot finish base task"); }
	afterFinish() {}
}
/** @extends {CMCTask<MediaValueHash<?>>} */
class UploadFileTask extends CMCTask {
	/**
	 * @param {MediaCreatorApp} app
	 * @param {File} file
	 */
	constructor(app, file) {
		super(app);
		this.file = file;
	}
	onQueue() {}
	getTitle() { return `Upload "${this.file.name}"`; }
	run() {
		let p = new Progress();
		// probe with ffmpeg
		FFmpegAccessor.do_probe(this.file).then(async (probeResult) => {
			// attempt to parse with any upload handler
			for (let h of this.app.upload_handlers) {
				let p2 = h(this.file, probeResult);
				if (p2 == null) continue;
				p2.onProgressUpdated.push((pv) => p.setProgress(pv));
				try {
					let value = await p2.promise;
					// The upload completed successfully!
					p.setResult(await value.saveAndHash());
				} catch {
					// The upload failed, continue to next handler
				}
			}
		});
		return p;
	}
	/** @param {MediaValueHash<?>} result */
	finish(result) {
		// add uploaded file to scene
		let operator = new MediaOperatorInstance(this.app, { x: 0, y: 0 }, mo_file, { filename: this.file.name, valueHash: result });
		this.app.addOperator(operator);
		this.app.afterAction();
	}
	afterFinish() {
		this.app.updateRunAllButton();
	}
}
/** @extends {CMCTask<MediaValueHash<?>>} */
class UpdateOutputValueTask extends CMCTask {
	/**
	 * @param {MediaCreatorApp} app
	 * @param {MediaOperatorInstance<?, ?, ?>} operator
	 * @param {number} outputNo
	 */
	constructor(app, operator, outputNo) {
		super(app);
		this.operator = operator;
		this.outputNo = outputNo;
	}
	onQueue() {
		this.operator.updateElementOutputs();
	}
	getTitle() { return `Update "${this.operator.getTitle()}"`; }
	run() {
		this.operator.updateElementOutputs();
		// Get values and ensure there are no nulls
		let values = this.app.getActualValuesForOperatorInputs(this.operator);
		/** @type {MediaValueHash<?>[]} */
		let validValues = [];
		for (let value of values) {
			if (value == null) throw new Error("can't update output value because not all inputs are available");
			else validValues.push(value);
		}
		// Evaluate operator
		return this.operator.getOutputValue(validValues, this.outputNo);
	}
	/** @param {MediaValueHash<?>} result */
	finish(result) {
		// Save newly created value & update DOM
		let outputObj = this.operator.currentState.outputs[this.outputNo];
		outputObj.currentValue = result;
		outputObj.needsUpdate = false;
	}
	afterFinish() {
		this.app.onOutputValueUpdated(this.operator, this.outputNo)
	}
}

class TrackedTouch {
	/**
	 * @param {MediaCreatorApp} app
	 * @param {Element | null} targetElement
	 * @param {Point} initialPos
	 * @param {number} id
	 */
	constructor(app, initialPos, targetElement, id) {
		this.app = app
		this.x = initialPos.x
		this.y = initialPos.y
		this.id = id
		this.mode = app.getTouchMode(this, targetElement)
	}
	/**
	 * @param {Point} newPos
	 */
	updatePos(newPos) {
		if (newPos.x == this.x && newPos.y == this.y) return;
		this.mode.onMove(this.x, this.y, newPos.x, newPos.y)
		this.x = newPos.x
		this.y = newPos.y
	}
	remove() {
		this.mode.onEnd(this.x, this.y)
		this.app.touches.splice(this.app.touches.indexOf(this), 1)
	}
	cancel() {
		this.mode.onCancel(this.x, this.y)
		this.app.touches.splice(this.app.touches.indexOf(this), 1)
	}
	toString() {
		return `TrackedTouch { x: ${this.x}; y: ${this.y}; mode: ${this.mode.toString()} }`
	}
}
class TouchMode {
	/** @param {TrackedTouch} touch */
	constructor(touch) {
		this.touch = touch
	}
	/**
	 * @param {Viewport} viewport
	 * @param {CanvasRenderingContext2D} canvas
	 */
	render(viewport, canvas) {}
	/**
	 * @param {number} previousX
	 * @param {number} previousY
	 * @param {number} newX
	 * @param {number} newY
	 */
	onMove(previousX, previousY, newX, newY) {}
	/**
	 * @param {number} previousX
	 * @param {number} previousY
	 */
	onEnd(previousX, previousY) {}
	/**
	 * @param {number} previousX
	 * @param {number} previousY
	 */
	onCancel(previousX, previousY) {}
}
class PanTouchMode extends TouchMode {
	/** @param {TrackedTouch} touch */
	constructor(touch) {
		super(touch);
	}
	/**
	 * @param {number} previousX
	 * @param {number} previousY
	 * @param {number} newX
	 * @param {number} newY
	 */
	onMove(previousX, previousY, newX, newY) {
		var previousPos = {
			x: avg(this.touch.app.touches.map((v) => v.x)),
			y: avg(this.touch.app.touches.map((v) => v.y))
		}
		var previousZoom = avg(this.touch.app.touches.map((v) => dist(v, previousPos)))
		var target = this.touch
		var newPos = {
			x: avg(this.touch.app.touches.map((v) => (v == target ? newX : v.x))),
			y: avg(this.touch.app.touches.map((v) => (v == target ? newY : v.y)))
		}
		var newZoom = avg(this.touch.app.touches.map((v) => dist(v == target ? {x:newX,y:newY} : v, newPos)))
		var zoom = newZoom / previousZoom
		if (previousZoom == 0 || newZoom == 0) zoom = 1
		var viewport = this.touch.app.viewport;
		viewport.x += newPos.x - previousPos.x;
		viewport.y += newPos.y - previousPos.y;
		viewport.zoomView(newPos, zoom);
		this.touch.app.updateViewport();
	}
}
class DragNewOperatorOutTouchMode extends TouchMode {
	/**
	 * @param {TrackedTouch} touch
	 * @param {{ config: ?, operator: MediaOperatorDefinition<?, ?, ?> }} provider
	 */
	constructor(touch, provider) {
		super(touch);
		this.provider = provider;
		this.element = new MediaOperatorInstance(this.touch.app, { x: 0, y: 0 }, provider.operator, provider.config).createPalettePreviewElement();
		document.querySelector("#mainContainer")?.appendChild(this.element);
		this.element.style.transform = `scale(${this.touch.app.viewport.zoom})`;
		this.element.style.left = `-1000px`;
		let box = this.element.getBoundingClientRect();
		this.displayOffset = {
			x: box.width / -2,
			y: box.height / -2
		};
	}
	/**
	 * @param {number} previousX
	 * @param {number} previousY
	 * @param {number} newX
	 * @param {number} newY
	 */
	onMove(previousX, previousY, newX, newY) {
		this.element.style.left = `${newX+this.displayOffset.x}px`;
		this.element.style.top = `${newY+this.displayOffset.y}px`;
	}
	/**
	 * @param {number} previousX
	 * @param {number} previousY
	 */
	onEnd(previousX, previousY) {
		this.element.remove();
		if (previousX > 0) {
			// Create operator!
			let pos = this.touch.app.viewport.screenPosToStagePos({
				x: previousX+this.displayOffset.x,
				y: previousY+this.displayOffset.y
			});
			let newOp = new MediaOperatorInstance(this.touch.app, pos, this.provider.operator, this.provider.config);
			newOp.setCurrentState(this.provider.config, newOp.currentState.inputs.toJSON());
			this.touch.app.addOperator(newOp);
			this.touch.app.afterAction();
		}
	}
	/**
	 * @param {number} previousX
	 * @param {number} previousY
	 */
	onCancel(previousX, previousY) {
		this.element.remove();
	}
}
class ClickOrMoveOperatorTouchMode extends TouchMode {
	/**
	 * @param {TrackedTouch} touch
	 * @param {MediaOperatorInstance<?, ?, ?>} operator
	 */
	constructor(touch, operator) {
		super(touch);
		this.operator = operator;
		this.movement = 0;
		this.operatorPos = { x: operator.pos.x, y: operator.pos.y };
	}
	/**
	 * @param {number} previousX
	 * @param {number} previousY
	 * @param {number} newX
	 * @param {number} newY
	 */
	onMove(previousX, previousY, newX, newY) {
		// calculate movement
		let dx = newX - previousX;
		let dy = newY - previousY;
		this.movement += Math.hypot(dx, dy);
		this.operatorPos.x += dx/this.touch.app.viewport.zoom;
		this.operatorPos.y += dy/this.touch.app.viewport.zoom;
		// move operator
		this.operator.pos.x = Math.round(this.operatorPos.x);
		this.operator.pos.y = Math.round(this.operatorPos.y);
		this.touch.app.updateViewport();
	}
	/**
	 * @param {number} previousX
	 * @param {number} previousY
	 */
	onEnd(previousX, previousY) {
		if (this.movement < 5) {
			// Clicked on operator - open dialog
			let dialog = this.operator.operator.dialog(this.operator, this.operator.currentState.fullConfig);
			dialog.show();
		} else if (previousX < 0) {
			// remove operator
			this.touch.app.removeOperator(this.operator);
			this.touch.app.afterAction();
		} else {
			// just moved the operator
			this.touch.app.afterAction();
		}
	}
}
class DrawConnectionFromOutputTouchMode extends TouchMode {
	/**
	 * @param {TrackedTouch} touch
	 * @param {MediaOperatorInstance<?, ?, ?>} operator
	 * @param {number} outputIdx
	 */
	constructor(touch, operator, outputIdx) {
		super(touch);
		this.operator = operator;
		this.outputIdx = outputIdx;
		this.startPos = { x: this.touch.x, y: this.touch.y };
		this.displayElement = document.createElementNS("http://www.w3.org/2000/svg", "path");
		this.displayElement.setAttribute("fill", "none");
		this.displayElement.setAttribute("stroke", "white");
		this.displayElement.setAttribute("stroke-linecap", "round");
		this.displayElement.setAttribute("stroke-width", String(3 * this.touch.app.viewport.zoom));
		this.touch.app.backgroundSVG.appendChild(this.displayElement);
	}
	/**
	 * @param {number} previousX
	 * @param {number} previousY
	 * @param {number} newX
	 * @param {number} newY
	 */
	onMove(previousX, previousY, newX, newY) {
		this.displayElement.setAttribute("d", Connection.getPath(
			this.touch.app.viewport.zoom,
			this.startPos,
			{ x: newX, y: newY }
		));
	}
	/**
	 * @param {number} previousX
	 * @param {number} previousY
	 */
	onEnd(previousX, previousY) {
		this.displayElement.remove();
		// Attempt to finish connection
		let box = this.touch.app.backgroundSVG.getBoundingClientRect();
		let targetElement = document.elementFromPoint(previousX+box.left, previousY+box.top);
		let targetObj = this.touch.app.collideElement(targetElement);
		if (targetObj.type == "input") {
			let worked = this.touch.app.tryCreateConnection(this.operator, this.outputIdx, targetObj.operator, targetObj.idx);
			if (worked) return;
			// Attempt to use a custom adapter
			let srcType = this.operator.currentState.outputs[this.outputIdx].type;
			console.warn(targetObj.operator.operator);
			for (let a of targetObj.operator.operator.customAdapters) {
				let result = a(targetObj.operator.currentState.config, targetObj.operator.currentState.inputs.getInputTypes(), targetObj.idx, srcType);
				if (result != null) {
					let newOp = this.touch.app.replaceOperator(targetObj.operator, result.operator, result.config, result.inputConfig);
					this.touch.app.tryCreateConnection(this.operator, this.outputIdx, newOp, targetObj.idx);
					return;
				}
			}
		}
		if (targetObj.type == "operator") {
			let worked = this.touch.app.tryCreateConnection(this.operator, this.outputIdx, targetObj.operator, null);
			if (worked) return;
			// Attempt to use a custom adapter
			let srcType = this.operator.currentState.outputs[this.outputIdx].type;
			for (let a of targetObj.operator.operator.customAdapters) {
				let result = a(targetObj.operator.currentState.config, targetObj.operator.currentState.inputs.getInputTypes(), null, srcType);
				if (result != null) {
					let newOp = this.touch.app.replaceOperator(targetObj.operator, result.operator, result.config, result.inputConfig);
					this.touch.app.tryCreateConnection(this.operator, this.outputIdx, newOp, 0);
					return;
				}
			}
		}
	}
	/**
	 * @param {number} previousX
	 * @param {number} previousY
	 */
	onCancel(previousX, previousY) {
		this.displayElement.remove();
	}
}
class DrawConnectionFromInputTouchMode extends TouchMode {
	/**
	 * @param {TrackedTouch} touch
	 * @param {MediaOperatorInstance<?, ?, ?>} operator
	 * @param {number} inputIdx
	 */
	constructor(touch, operator, inputIdx) {
		super(touch);
		this.operator = operator;
		this.inputIdx = inputIdx;
		[...this.touch.app.connections].filter((v) => v.destOp == operator && v.destInputIdx == inputIdx).forEach((v) => this.touch.app.removeConnection(v));
		this.startPos = { x: this.touch.x, y: this.touch.y };
		this.displayElement = document.createElementNS("http://www.w3.org/2000/svg", "path");
		this.displayElement.setAttribute("fill", "none");
		this.displayElement.setAttribute("stroke", "white");
		this.displayElement.setAttribute("stroke-linecap", "round");
		this.displayElement.setAttribute("stroke-width", String(3 * this.touch.app.viewport.zoom));
		this.touch.app.backgroundSVG.appendChild(this.displayElement);
	}
	/**
	 * @param {number} previousX
	 * @param {number} previousY
	 * @param {number} newX
	 * @param {number} newY
	 */
	onMove(previousX, previousY, newX, newY) {
		this.displayElement.setAttribute("d", Connection.getPath(
			this.touch.app.viewport.zoom,
			{ x: newX, y: newY },
			this.startPos
		));
	}
	/**
	 * @param {number} previousX
	 * @param {number} previousY
	 */
	onEnd(previousX, previousY) {
		this.displayElement.remove();
		// Attempt to finish connection
		let box = this.touch.app.backgroundSVG.getBoundingClientRect();
		let targetElement = document.elementFromPoint(previousX+box.left, previousY+box.top);
		let targetObj = this.touch.app.collideElement(targetElement);
		if (targetObj.type == "output") {
			// finish connection
			this.touch.app.tryCreateConnection(targetObj.operator, targetObj.idx, this.operator, this.inputIdx);
		}
	}
	/**
	 * @param {number} previousX
	 * @param {number} previousY
	 */
	onCancel(previousX, previousY) {
		this.displayElement.remove();
	}
}




let app = new MediaCreatorApp();
app.addMouseEventListeners();
app.addShortcutKeysEventListeners();
app.addDragAndDropEventListeners();

(function f() { requestAnimationFrame(f); })(); // So APPARENTLY... if there's nothing in the JS work queue, Chrome will just -forget- to convert canvases to blobs? So okay then. Here's some more work, Google Chrome. I hope you're happy.



/** @type {MediaOperatorDefinition<{ filename: string, valueHash: MediaValueHash<?> }, {}, []>} */
let mo_file = {
	inputConfig: new NoInputConfig(app),
	setup: (config, inputTypes) => ({}),
	customAdapters: [],
	getOutputs: (config, inputTypes) => [
		/** @type {MediaOperatorDefinedOutput<?, []>} */ ({
			type: config.valueHash.type,
			exec: (inputs) => {
				let p = new Progress();
				config.valueHash.getParsedValue().then((v) => p.setResult(v.value));
				return p;
			}
		})
	],
	configEquals: (a, b) => a.valueHash.valueHash == b.valueHash.valueHash,
	makePreviewElement: (config) => {
		let e = document.createElement("div");
		e.innerHTML = `<h4>File</h4><p></p>`;
		e.children[1].textContent = config.filename;
		return e;
	},
	dialog: OpEditDialog.createProvider((element, currentConfig) => {
		// Build content
		element.appendChild(document.createElement("p")).innerText = "Display filename:";
		let text = element.appendChild(document.createElement("input"));
			text.setAttribute("type", "text");
			text.value = currentConfig.filename;
		// New config provider
		return () => ({ filename: text.value, valueHash: currentConfig.valueHash });
	})
};
app.registerSerializer(
	"file", mo_file,
	(c) => ({
		filename: c.filename,
		typeID: app.getTypeIDOfMediaType(c.valueHash.type),
		type: c.valueHash.type.toJSON(),
		value: c.valueHash.valueHash
	}),
	Utils.bindObj(["filename", "typeID", "type", "value"], (d) => {
		let type = app.media_type_ids.get(String(d.typeID))?.fromJSON(d.type);
		if (type == undefined) throw new Error("Failed to decode media type: " + JSON.stringify(d.typeID));
		let valueHash = new MediaValueHash(type, String(d.value));
		return { filename: String(d.filename), valueHash };
	})
);
