/** @template T */
class MediaType {
	/**
	 * @param {Blob} blob
	 * @returns {Promise<T>}
	 */
	async parse(blob) {
		throw new Error(`Cannot parse values with base media type`);
	}
	/**
	 * @param {T} value
	 * @returns {Promise<Blob>}
	 */
	async save(value) {
		throw new Error(`Cannot save values with base media type`);
	}
	/** @returns {string} */
	getFileExtension() { throw new Error(`Cannot get file extension of base media type`); }
	/**
	 * @param {T} value
	 * @param {HTMLCanvasElement} canvas
	 */
	async drawPreviewImage(value, canvas) {}
	/**
	 * @param {T} value
	 * @param {HTMLElement} element
	 */
	displayInDialog(value, element) {}
	getAppearance() {
		return {
			color: "#800",
			whiteText: true,
			text: "ERROR"
		};
	}
	/** @param {MediaType<?>} other */
	equals(other) {
		return false;
	}
	/** @returns {JSONValue} */
	toJSON() {
		throw new Error(`Cannot save base media type to JSON`);
	}
	/**
	 * @param {JSONValue} data
	 * @returns {MediaType<?>}
	 */
	static fromJSON(data) {
		throw new Error(`Cannot save base media type to JSON`);
	}
}
/** @template T */
class MediaValueHash {
	/**
	 * @param {MediaType<T>} type
	 * @param {string} valueHash
	 */
	constructor(type, valueHash) {
		this.type = type;
		this.valueHash = valueHash;
	}
	/** @param {MediaValueHash<any>} other */
	equals(other) {
		return this.type.equals(other.type) && this.valueHash == other.valueHash;
	}
	async getParsedValue() {
		let blob = BlobStore.get(this.valueHash);
		let value = await this.type.parse(blob);
		return new MediaValue(this.type, value);
	}
	/**
	 * @template T
	 * @param {MediaType<T>} type
	 * @param {Blob} blob
	 * @returns {Promise<MediaValueHash<T>>}
	 */
	static async createFromBlob(type, blob) {
		let hash = await BlobStore.save(blob);
		return new MediaValueHash(type, hash);
	}
}
/** @template T */
class MediaValue {
	/**
	 * @param {MediaType<T>} type
	 * @param {T} value
	 */
	constructor(type, value) {
		this.type = type;
		this.value = value;
	}
	async saveAndHash() {
		let blob = await this.type.save(this.value);
		let hash = await BlobStore.save(blob);
		return new MediaValueHash(this.type, hash);
	}
	/**
	 * @template U
	 * @param {MediaType<U>} targetType
	 * @returns {MediaValue<U>}
	 */
	cast(targetType) {
		//@ts-ignore
		if (this.type.equals(targetType)) return this;
		throw new Error(`Invalid media type cast! Expected ${JSON.stringify(targetType.getAppearance().text)} but got ${JSON.stringify(this.type.getAppearance().text)}`);
	}
	/** @param {MediaValue<any>} other */
	async equals(other) {
		if (! this.type.equals(other.type)) return false;
		let hash1 = this.saveAndHash();
		let hash2 = other.saveAndHash();
		return (await hash1).valueHash == (await hash2).valueHash;
	}
}
/**
 * @template T
 * @typedef {{ type: MediaType<T>, exec: (inputs: MediaValue<?>[]) => Progress<MediaValue<T>> }} MediaOperatorDefinedOutput
 */
/**
 * @template {Object} T Saved config type
 * @template {Object} V Generated config type
 * @typedef {{ slowSetup: (config: T) => Promise<V>, getInputs: (config: T & V) => MediaType<?>[], getOutputs: (config: T & V) => MediaOperatorDefinedOutput<?>[], tryAdapt: (config: T, setupResult: V, input: number | null, newType: MediaType<?>) => { config: T, setupResult: V }, configEquals: (a: T & V, b: T & V) => boolean, makePreviewElement: (config: T & V) => HTMLElement, dialog: (op: MediaOperatorInstance<T, V>, currentConfig: T & V) => CMCDialog }} MediaOperatorDefinition
 */
/**
 * @template {Object} T Saved config type
 * @template {Object} V Generated config type
 * @typedef {{ config: T, slowSetupStatus: true, rawSetupResult: V, fullConfig: T & V, inputTypes: MediaType<?>[], outputs: (MediaOperatorDefinedOutput<?> & { currentValue: MediaValueHash<?> | null, needsUpdate: boolean })[] }} CompleteMOIState
 */
/**
 * @template {Object} T Saved config type
 * @template {Object} V Generated config type
 */
class MediaOperatorInstance {
	/**
	 * @param {MediaCreatorApp} app
	 * @param {{ x: number, y: number }} pos
	 * @param {MediaOperatorDefinition<T, V>} operator
	 * @param {T} initialConfig
	 */
	constructor(app, pos, operator, initialConfig) {
		this.app = app;
		this.pos = pos;
		this.operator = operator;
		/** @type {{ config: T, slowSetupStatus: false | Promise<CompleteMOIState<T, V>> } | CompleteMOIState<T, V>} */
		this.currentState = {
			config: initialConfig,
			slowSetupStatus: false
		};
		this.element = MediaOperatorInstance.createElement();
	}
	static createElement() {
		let parent = document.createElement("div");
		parent.classList.add("operator");
		let inputContainer = parent.appendChild(document.createElement("div"));
		inputContainer.classList.add("inputContainer");
		let mainContainer = parent.appendChild(document.createElement("div"));
		mainContainer.classList.add("mainContainer");
		let outputContainer = parent.appendChild(document.createElement("div"));
		outputContainer.classList.add("outputContainer");
		return { parent, inputContainer, mainContainer, outputContainer };
	}
	updateElementPos() {
		if (this.app.viewport.zoom == 1) this.element.parent.style.transform = ``;
		else this.element.parent.style.transform = `scale(${this.app.viewport.zoom})`;
		let box = this.element.parent.getBoundingClientRect();
		let centerPos = this.app.viewport.stagePosToScreenPos(this.pos);
		this.element.parent.style.left = `${centerPos.x - (box.width / 20000000)}px`;
		this.element.parent.style.top = `${centerPos.y - (box.height / 20000000)}px`;
	}
	updateElementPreviewAndInputs() {
		if (this.currentState.slowSetupStatus != true) {
			this.element.parent.style.filter = "brightness(0.5)";
			return;
		} else {
			this.element.parent.style.filter = "";
		}
		// preview
		[...this.element.mainContainer.children].forEach((v) => v.remove());
		this.element.mainContainer.appendChild(this.operator.makePreviewElement(this.currentState.fullConfig));
		// inputs
		[...this.element.inputContainer.children].forEach((v) => v.remove());
		for (let input of this.operator.getInputs(this.currentState.fullConfig)) {
			// make element for this input
			let a = input.getAppearance();
			let e = this.element.inputContainer.appendChild(document.createElement("div"));
			e.setAttribute("style", `border-top-left-radius: 0.5em; border-top-right-radius: 0.5em; background: ${a.color}; color: ${a.whiteText ? "white" : "black"}; padding: 0.5em; text-align: center;`);
			e.textContent = a.text;
		}
	}
	updateElementOutputs() {
		if (this.currentState.slowSetupStatus != true) {
			this.element.parent.style.filter = "brightness(0.5)";
			return;
		} else {
			this.element.parent.style.filter = "";
		}
		// outputs
		let canGenerateOutputs = ! this.app.getActualValuesForOperatorInputs(this).includes(null);
		[...this.element.outputContainer.children].forEach((v) => v.remove());
		for (let [idx, output] of this.currentState.outputs.entries()) {
			// make element for this output
			let a = output.type.getAppearance();
			let e = this.element.outputContainer.appendChild(document.createElement("div"));
			e.innerHTML = `<div style="background: ${a.color}; color: ${a.whiteText ? "white" : "black"}; padding: 0.5em; text-align: center;"></div><div style="border-bottom-left-radius: 0.5em; border-bottom-right-radius: 0.5em; background: color-mix(in srgb, ${a.color}, black); padding: 0.25em; display: flex; flex-direction: row; justify-content: space-evenly; align-items: center;"><button class="theme-btn"></button><canvas width="1" height="1" style="margin: 0.25em; height: 1.5em; width: auto;"></canvas><span><button class="theme-btn" style="display: block; margin-top: 0.125em; margin-bottom: 0; padding: 0.125em; width: 1em; height: 1em; line-height: 0;"><svg viewBox="0 0 10 10"><path d="M 1 2 L 2 1 L 5 4 L 8 1 L 9 2 L 6 5 L 9 8 L 8 9 L 5 6 L 2 9 L 1 8 L 4 5 Z" /></svg></button><button class="theme-btn" style="margin-bottom: 0.125em; padding: 0.125em; width: 1em; height: 1em; line-height: 0;"><svg viewBox="0 0 10 10"><path d="M 1 4 L 1 1 L 4 1 L 4 2 L 2 2 L 2 4 Z M 6 1 L 9 1 L 9 4 L 8 4 L 8 2 L 6 2 Z M 9 6 L 9 9 L 6 9 L 6 8 L 8 8 L 8 6 Z M 4 9 L 1 9 L 1 6 L 2 6 L 2 8 L 4 8 Z" /></svg></button></span></div>`;
			e.children[0].textContent = a.text;
			// recalc button
			{
				let recalcButtonBackground = canGenerateOutputs ? (output.needsUpdate ? "#BBF" : "#EEE") : "#AAA";
				let recalcButtonAccent = canGenerateOutputs ? (output.needsUpdate ? "#22F" : "#004") : "#999";
				let barID = String(Math.random()).substring(2);
				e.children[1].children[0].setAttribute("style", `background: ${recalcButtonBackground};`);
				e.children[1].children[0].innerHTML = `<svg style="width: 1.5em;" xmlns="http://www.w3.org/2000/svg" viewBox="0 0 20 20"><circle cx="10" cy="10" r="7" fill="${recalcButtonAccent}" /><g><rect x="8.5" y="1" width="3" height="18" fill="${recalcButtonAccent}" id="bar${barID}" /><use href="#bar${barID}" style="transform-origin: center; transform: rotate(45deg);" /><use href="#bar${barID}" style="transform-origin: center; transform: rotate(90deg);" /><use href="#bar${barID}" style="transform-origin: center; transform: rotate(135deg);" /></g><path d="M 8 6 L 8 14 L 13 10 Z" fill="${recalcButtonBackground}" /></svg>`
			}
			if (canGenerateOutputs) e.children[1].children[0].addEventListener("click", () => this.app.requestTaskUpdateOutputValue(this, idx));
			else e.children[1].children[0].setAttribute("disabled", "true");
			// output
			let outputValue = output.currentValue;
			if (outputValue != null) {
				// display
				let previewImg = e.children[1].children[1];
				outputValue.getParsedValue().then((v) => {
					if (previewImg instanceof HTMLCanvasElement) {
						v.type.drawPreviewImage(v.value, previewImg);
					}
					// open popup button
					previewImg.nextElementSibling?.lastChild?.addEventListener("click", () => {
						let d = new MediaValueDisplayDialog(v);
						d.show();
					});
				});
				// x button
				e.children[1].children[2].children[0].addEventListener("click", () => {
					if (this.currentState.slowSetupStatus == true) {
						// Remove output value
						output.currentValue = null;
						output.needsUpdate = true;
						// Update
						this.app.onOutputValueUpdated(this, idx);
					}
				});
				// needs update icon
				if (output.needsUpdate) {
					let icon = document.createElementNS("http://www.w3.org/2000/svg", "svg");
					icon.setAttribute("style", `width: 1.5em; height: 1.5em;`);
					icon.setAttribute("viewBox", "0 0 40 40");
					icon.innerHTML = `<path d="M 20 4 L 4 36 L 36 36 Z M 8 34 L 20 10 L 32 34 Z M 19 17 L 21 17 L 21 28 L 19 28 Z M 20 30 A 1 1 0 0 0 20 32 A 1 1 0 0 0 20 30 Z" fill="#F80" />`;
					e.children[1].children[0].insertAdjacentElement("afterend", icon);
				}
			} else {
				e.children[1].children[1].remove();
				e.children[1].children[1].remove();
			}
		}
	}
	/** @param {V} rawSetupResult */
	createPalettePreviewElement(rawSetupResult) {
		this.setCurrentStateWithSetupResult(this.currentState.config, rawSetupResult);
		[...this.element.outputContainer.children].forEach((v) => {
			v.children[0].setAttribute("style", v.children[0].getAttribute("style") + ` border-bottom-left-radius: 0.5em; border-bottom-right-radius: 0.5em;`);
			v.children[1].remove();
		});
		return this.element.parent;
	}
	/** @returns {Promise<CompleteMOIState<T, V>>} */
	requestCompleteState() {
		if (this.currentState.slowSetupStatus == true) return Promise.resolve(this.currentState);
		if (this.currentState.slowSetupStatus == false) {
			this.updateElementPreviewAndInputs();
			// Initiate slow setup
			return this.currentState.slowSetupStatus = (async () => {
				let rawSetupResult = await this.operator.slowSetup(this.currentState.config);
				return this.setCurrentStateWithSetupResult(this.currentState.config, rawSetupResult);
			})();
		} else return this.currentState.slowSetupStatus;
	}
	/**
	 * @param {T} config
	 * @param {V} rawSetupResult
	 */
	setCurrentStateWithSetupResult(config, rawSetupResult) {
		let fullConfig = Object.assign({}, config, rawSetupResult);
		this.currentState = {
			config,
			slowSetupStatus: true,
			rawSetupResult,
			fullConfig,
			inputTypes: this.operator.getInputs(fullConfig),
			outputs: this.operator.getOutputs(fullConfig).map((v) => Object.assign(v, { currentValue: null, needsUpdate: true }))
		};
		this.updateElementPreviewAndInputs();
		this.updateElementOutputs();
		this.app.updateViewport();
		return this.currentState;
	}
	/**
	 * @param {MediaValueHash<?>[]} inputs
	 * @param {number} outputIdx
	 * @returns {Progress<MediaValueHash<?>>}
	 */
	getOutputValue(inputs, outputIdx) { let p = new Progress(); (async () => {
		// get complete state
		let completeState = await this.requestCompleteState();
		let output = completeState.outputs[outputIdx];
		// setup compound progress
		let outputRelativeTime = 10;
		let outputTime = outputRelativeTime / (outputRelativeTime + inputs.length);
		let miscTime = 1 / (outputRelativeTime + inputs.length);
		// dereference all inputs
		/** @type {MediaValue<?>[]} */
		let inputValues = [];
		for (let input of inputs) {
			inputValues.push(await input.getParsedValue());
			p.setProgress(miscTime * inputValues.length);
		}
		// compute output value
		let outputValue = output.exec(inputValues);
		p.trackProgress(outputValue, (pv) => (1 - outputTime) + (outputTime * pv));
		outputValue.then((value) => value.saveAndHash().then((v) => p.setResult(v)));
	})(); return p; }
	/**
	 * @param {number | null} input
	 * @param {MediaType<any>} newType
	 */
	tryAdapt(input, newType) {
		if (this.currentState.slowSetupStatus != true) return;
		let newState = this.operator.tryAdapt(this.currentState.config, this.currentState.rawSetupResult, input, newType);
		this.setCurrentStateWithSetupResult(newState.config, newState.setupResult);
	}
	/** @returns {JSONValue} */
	save() {
		if (this.currentState.slowSetupStatus != true) throw new Error("Not done setting up!");
		/** @type {OperatorSerializer<T, V> | undefined} */
		let serializer = undefined;
		for (let s of this.app.operator_serializers) {
			if (s.operator == this.operator) serializer = s;
		}
		if (serializer == undefined) throw new Error("Operator cannot be serialized!");
		// Serialize!
		let type = serializer.id;
		let pos = Object.assign({}, this.pos);
		let config = structuredClone(serializer.serializeConfig(this.currentState.config));
		/** @type {{ i: number, value: string, needsUpdate: boolean }[]} */
		let outputs = [];
		for (let [i, o] of this.currentState.outputs.entries()) {
			if (o.currentValue != null) {
				outputs.push({ i, value: o.currentValue.valueHash, needsUpdate: o.needsUpdate });
			}
		}
		return { type, pos, config, outputs };
	}
	/**
	 * @param {MediaCreatorApp} app
	 * @param {JSONValue} data
	 * @returns {MediaOperatorInstance<?, ?>}
	 */
	static load(app, data) {
		let loaded = Utils.obj(data, ["type", "pos", "config", "outputs"]);
		let serializer = app.operator_serializers.find((v) => v.id == loaded.type) ?? die("Unknown operator type: " + JSON.stringify(loaded.type));
		let pos = Utils.obj(loaded.pos, ["x", "y"]);
		let loadedPos = { x: typeof pos.x == "number" ? pos.x : die("X position must be a number"), y: typeof pos.y == "number" ? pos.y : die("Y position must be a number") };
		let loadedOutputs = loaded.outputs instanceof Array ? loaded.outputs
			.map((v) => Utils.obj(v, ["i", "value", "needsUpdate"]))
			.map((v, i) => ({
				i: typeof v.i == "number" ? v.i : die(`Output ${i} index must be a number`),
				value: typeof v.value == "string" ? v.value : die(`Output ${i} value hash must be a string`),
				needsUpdate: typeof v.needsUpdate == "boolean" ? v.needsUpdate : die(`Output ${i} needs update flag must be a boolean`)
			}))
		: die("Outputs must be an array");
		return this.loadFromSerializer(app, serializer, loadedPos, loaded.config, loadedOutputs);
	}
	/**
	 * @template {Object} T
	 * @template {Object} V
	 * @param {MediaCreatorApp} app
	 * @param {OperatorSerializer<T, V>} serializer
	 * @param {Point} pos
	 * @param {JSONValue} config
	 * @param {{ i: number, value: string, needsUpdate: boolean }[]} outputs
	 * @returns {MediaOperatorInstance<T, V>}
	 */
	static loadFromSerializer(app, serializer, pos, config, outputs) {
		let parsedConfig = serializer.deserializeConfig(config);
		let operator = new MediaOperatorInstance(app, pos, serializer.operator, parsedConfig);
		operator.requestCompleteState().then((state) => {
			outputs.forEach((o) => {
				let output = state.outputs[o.i];
				output.currentValue = new MediaValueHash(output.type, o.value);
				output.needsUpdate = o.needsUpdate;
			});
			app.operators.forEach((v) => v.updateElementOutputs());
		});
		return operator;
	}
}

/**
 * @template {Object} T Saved config type
 * @template {Object} V Generated config type
 */
class OpEditDialog extends CMCDialog {
	/**
	 * @param {MediaOperatorInstance<T, V>} operator
	 * @param {T & V} currentConfig
	 */
	constructor(operator, currentConfig) {
		super(`Edit "${operator.element.mainContainer.querySelector("h4")?.innerText ?? operator.constructor.name}"`);
		this.appendHeaderButton("Close", false, "close");
		this.appendHeaderButton("Save", true, [this.doSave, "close"]);
		this.operator = operator;
		this.currentConfig = currentConfig;
		/** @type {() => T} */
		this.getNewConfig = () => Object.assign({}, currentConfig);
	}
	doSave() {
		this.operator.currentState.config = this.getNewConfig();
		this.operator.app.onOperatorConfigUpdated(this.operator);
		this.operator.requestCompleteState().then(() => this.operator.app.afterAction());
	}
	/**
	 * @template {Object} T Saved config type
	 * @template {Object} V Generated config type
	 * @param {(element: HTMLElement, currentConfig: T & V) => (() => T)} buildFunc
	 */
	static createProvider(buildFunc) {
		return (/** @type {MediaOperatorInstance<T, V>} */ operator, /** @type {T & V} */ currentConfig) => {
			let dialog = new OpEditDialog(operator, currentConfig);
			dialog.getNewConfig = buildFunc(dialog.content, currentConfig);
			return dialog;
		};
	}
}
class MediaValueDisplayDialog extends CMCDialog {
	/**
	 * @param {MediaValue<?>} value
	 */
	constructor(value) {
		super(`Preview`);
		this.appendHeaderButton("Download", false, this.download);
		this.appendHeaderButton("Done", true, "close");
		this.value = value;
		// setup content
		this.content.setAttribute("style", "display: flex;");
		this.value.type.displayInDialog(value.value, this.content);
	}
	download() {
		this.value.saveAndHash().then((v) => {
			let blob = BlobStore.get(v.valueHash);
			let url = URL.createObjectURL(blob);
			let a = document.createElement("a");
			a.href = url;
			a.download = "output." + v.type.getFileExtension();
			a.click();
		});
	}
}

/**
 * @template {Object} T Saved config type
 * @template {Object} V Generated config type
 * @typedef {{ id: string, operator: MediaOperatorDefinition<T, V>, serializeConfig: (config: T) => JSONValue, deserializeConfig: (data: JSONValue) => T }} OperatorSerializer
 */
