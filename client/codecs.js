/**
 * @template T Encoded type
 * @template V Decoded type
 */
class Codec {
	/**
	 * @param {T} encoded
	 * @returns {V}
	 */
	decode(encoded) { throw new Error("Cannot decode with this codec"); }
	/**
	 * @param {V} decoded
	 * @returns {T}
	 */
	encode(decoded) { throw new Error("Cannot encode with this codec"); }
	/**
	 * @template W
	 * @param {Codec<V, W>} nextCodec
	 */
	then(nextCodec) {
		return Codec.of(
			(encoded) => nextCodec.decode(this.decode(encoded)),
			(decoded) => this.encode(nextCodec.encode(decoded))
		);
	}
	/**
	 * @returns {Codec<T | null, V | null>}
	 */
	optional() {
		return Codec.of(
			(encoded) => encoded == null ? null : this.decode(encoded),
			(decoded) => decoded == null ? null : this.encode(decoded)
		);
	}
	/**
	 * @returns {Codec<T[], V[]>}
	 */
	listOf() {
		return Codec.of(
			(encoded) => encoded.map((v) => this.decode(v)),
			(decoded) => decoded.map((v) => this.encode(v))
		);
	}
	/**
	 * @template T
	 * @template V
	 * @param {(encoded: T) => V} decoder
	 * @param {(decoded: V) => T} encoder
	 * @returns {Codec<T, V>}
	 */
	static of(decoder, encoder) {
		let c = new Codec();
		c.decode = decoder;
		c.encode = encoder;
		return c;
	}
	/**
	 * @template T
	 * @returns {Codec<T, T>}
	 */
	static identity() {
		return Codec.of((v) => v, (v) => v);
	}
	/**
	 * @template A
	 * @template {A} T
	 * @param {(v: A) => v is T} typeChecker
	 * @returns {Codec<A, T>}
	 */
	static as(typeChecker) {
		return Codec.of(
			(encoded) => {
				if (typeChecker(encoded)) return encoded;
				throw new Error("Incorrect type");
			},
			(decoded) => decoded
		);
	}
	/**
	 * @template {{ [x: string]: ? }} T
	 * @template {{ [K in keyof T]: ? }} V
	 * @param {{ [K in keyof T]: Codec<T[K], V[K]> }} codecs
	 * @returns {Codec<T, V>}
	 */
	static object(codecs) {
		return Codec.of(
			(encoded) => {
				/** @type {V} */
				// @ts-ignore
				let decoded = {};
				for (let k of Object.keys(codecs)) {
					// @ts-ignore
					decoded[k] = codecs[k].decode(encoded[k]);
				}
				return decoded;
			},
			(decoded) => {
				/** @type {T} */
				// @ts-ignore
				let encoded = {};
				for (let k of Object.keys(codecs)) {
					// @ts-ignore
					encoded[k] = codecs[k].encode(decoded[k]);
				}
				return encoded;
			}
		);
	}
}
