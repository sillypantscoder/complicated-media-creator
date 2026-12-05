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
	/**
	 * @param {T} value
	 * @returns {Promise<Blob>}
	 */
	async previewImageBlob(value) {
		return this.save(value);
	}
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
	async previewImageURL() {
		let blob = await this.type.previewImageBlob(this.value);
		let url = URL.createObjectURL(blob);
		return url;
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
		let hash1 = this.saveAndHash();
		let hash2 = other.saveAndHash();
		return (await hash1).valueHash == (await hash2).valueHash;
	}
}
/**
 * @template T Config type
 * @template V Main result type
 * @typedef {{ defaultConfig: () => T, makePreviewElement: (config: T) => HTMLElement, getInputs: (config: T) => MediaType<?>[], getOutputs: (config: T) => { type: MediaType<?>, timeWeight: number }[], execMain: (config: T, inputs: MediaValue<?>[]) => Progress<V>, execOutput: (mainResult: V, output: number) => Progress<MediaValue<?>>, configEquals: (a: T, b: T) => boolean, mainResultEquals: (a: V, b: V) => Promise<boolean> }} MediaOperatorDefinition
 */

/**
 * @template T Config type
 * @template V Main result type
 */
class MediaOperatorInstance {
	/**
	 * @param {MediaCreatorApp} app
	 * @param {{ x: number, y: number }} pos
	 * @param {MediaOperatorDefinition<T, V>} operator
	 */
	constructor(app, pos, operator) {
		this.app = app;
		this.pos = pos;
		this.operator = operator;
		this.config = operator.defaultConfig();
		/** @type {(MediaValueHash<?> | null)[]} */
		this.currentOutputs = [];
		/** @type {Map<{ inputs: MediaValueHash<?>[], config: T }, V>} */
		this.mainResultCache = new Map();
		/** @type {Map<{ mainResult: V, output: number }, MediaValueHash<?>>} */
		this.outputCache = new Map();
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
	updateElementPreviewAndInputsAndOutputs() {
		// preview
		[...this.element.mainContainer.children].forEach((v) => v.remove());
		this.element.mainContainer.appendChild(this.operator.makePreviewElement(this.config));
		// inputs
		[...this.element.inputContainer.children].forEach((v) => v.remove());
		for (let input of this.operator.getInputs(this.config)) {
			// make element for this input
			let a = input.getAppearance();
			let e = this.element.inputContainer.appendChild(document.createElement("div"));
			e.setAttribute("style", `border-top-left-radius: 0.5em; border-top-right-radius: 0.5em; background: ${a.color}; color: ${a.whiteText ? "white" : "black"}; padding: 0.5em;`);
			e.textContent = a.text;
		}
		// outputs
		[...this.element.outputContainer.children].forEach((v) => v.remove());
		/** @type {(MediaValueHash<any> | null)[]} */
		let newOutputs = [];
		for (let output of this.operator.getOutputs(this.config)) {
			// make element for this output
			let a = output.type.getAppearance();
			let e = this.element.outputContainer.appendChild(document.createElement("div"));
			e.innerHTML = `<div style="background: ${a.color}; color: ${a.whiteText ? "white" : "black"}; padding: 0.5em;"></div><div style="border-bottom-left-radius: 0.5em; border-bottom-right-radius: 0.5em; background: color-mix(in srgb, ${a.color}, black); padding: 0.5em; display: flex; flex-direction: row; justify-content: space-evenly;"><button class="theme-btn">R</button><button class="theme-btn">X</button><img style="height: 1em;"><button class="theme-btn">E</button></div>`;
			e.children[0].textContent = a.text;
			// recalc button
			let idx = newOutputs.length;
			e.children[1].children[0].addEventListener("click", () => this.app.requestTask(this, idx));
			// output
			let outputValue = this.currentOutputs[idx];
			if (outputValue != null) {
				newOutputs.push(outputValue);
				// x button
				e.children[1].children[1].addEventListener("click", () => {
					this.currentOutputs[idx] = null;
					this.updateElementPreviewAndInputsAndOutputs();
					this.updateElementPos();
				});
				// display
				outputValue.getParsedValue().then((v) => {
					v.previewImageURL().then((url) => {
						e.children[1].children[2].setAttribute("src", url);
					});
					// open popup button
					e.children[1].children[3].addEventListener("click", () => {
						console.log("todo: display MediaValue in popup", v);
					});
				});
			} else {
				newOutputs.push(null);
				e.children[1].children[1].remove();
				e.children[1].children[1].remove();
				e.children[1].children[1].remove();
			}
		}
		this.currentOutputs = newOutputs;
	}
	/** @param {MediaValueHash<?>[]} inputs */
	findMainResultCacheEntry(inputs) {
		for (let v of this.mainResultCache.entries()) {
			if (inputs.length != v[0].inputs.length) continue;
			for (let i = 0; i < inputs.length; i++) {
				if (! inputs[i].equals(v[0].inputs[i])) continue;
			}
			if (! this.operator.configEquals(this.config, v[0].config)) continue;
			return v[1];
		}
		return null;
	}
	/**
	 * @param {V} mainResult
	 * @param {number} output
	 * @returns {Progress<MediaValueHash<?>>}
	 */
	getOutputFromMainResult(mainResult, output) {
		let p = new Progress();
		(async () => {
			// check for cached output
			for (let v of this.outputCache.entries()) {
				if (output != v[0].output) continue;
				if (! await this.operator.mainResultEquals(mainResult, v[0].mainResult)) continue;
				return p.setResult(v[1]);
			}
			// create new output
			let o = this.operator.execOutput(mainResult, output);
			p.trackProgress(o);
			o.then((v) => v.saveAndHash()).then((outputValueHash) => {
				this.outputCache.set({ mainResult, output }, outputValueHash);
				p.setResult(outputValueHash);
			});
		})();
		return p;
	}
	/**
	 * @param {MediaValueHash<?>[]} inputs
	 * @param {number} output
	 * @returns {Progress<MediaValueHash<?>>}
	 */
	getOutputValue(inputs, output) {
		// check for cached main result
		let cachedResult = this.findMainResultCacheEntry(inputs);
		if (cachedResult != null) {
			// Use cached main result to get output
			return this.getOutputFromMainResult(cachedResult, output);
		} else {
			// Compound progress setup
			let p = new Progress();
			let outputTimeWeight = this.operator.getOutputs(this.config)[output].timeWeight;
			let mainResultPart = 1 / (1 + outputTimeWeight);
			let outputResultPart = outputTimeWeight / (1 + outputTimeWeight);
			// Get main result
			(async () => {
				let inputValues = [];
				for (let i of inputs) inputValues.push(await i.getParsedValue());
				return inputValues;
			})().then((inputValues) => {
				let mainProgress = this.operator.execMain(this.config, inputValues);
				p.trackProgress(mainProgress, (pv) => mainResultPart*pv);
				mainProgress.then((mainResult) => {
					// Cache the result
					this.mainResultCache.set({ inputs, config: this.config }, mainResult);
					// Get output
					let outputValue = this.getOutputFromMainResult(mainResult, output);
					p.trackProgress(outputValue, (pv) => mainResultPart+(pv*outputResultPart));
					outputValue.then((outputValueHash) => {
						p.setResult(outputValueHash);
					});
				});
			});
			return p;
		}
	}
}
