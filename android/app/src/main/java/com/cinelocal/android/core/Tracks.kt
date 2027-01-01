package com.cinelocal.android.core

import kotlinx.serialization.Serializable
import java.util.Locale

// Las pistas de audio y subtítulos de un vídeo (server/media.js, info) para elegirlas en la ficha antes de reproducir.
// La misma lógica que tracksHTML() y autoTracks() de src/renderer/app.js.

@Serializable data class AudioTrack(val n: Int = 0, val channels: Int = 2, val lang: String = "", val title: String = "", val def: Boolean = false)
/** [key]: «i0», la primera de dentro del vídeo; «x0», el primero de los archivos de al lado */
@Serializable data class SubTrack(val key: String = "", val lang: String = "", val title: String = "", val forced: Boolean = false, val external: Boolean = false)
@Serializable data class MediaInfo(val audio: List<AudioTrack> = emptyList(), val subs: List<SubTrack> = emptyList())

/** Lo elegido (null: lo que pondría el reproductor solo). [sub] «off»: sin subtítulos */
data class TrackPick(val audio: Int? = null, val sub: String? = null)

object Tracks {
    const val OFF = "off"
    private val ES = Locale.forLanguageTag("es-ES")

    /** El código de tres letras con el que se guardan los idiomas en Ajustes («es-ES» → spa) */
    fun code(lang: String): String {
        val l = lang.lowercase(Locale.ROOT)
        return Languages.ALL.firstOrNull { x -> x.tags.any { it.equals(l, true) } || x.tags.any { it.equals(l.substringBefore('-').substringBefore('_'), true) } }?.code ?: l
    }

    fun language(lang: String): String {
        if (lang.isBlank() || Regex("und|unk|mis|zxx|mul", RegexOption.IGNORE_CASE).matches(lang)) return ""
        Languages.ALL.firstOrNull { it.code == code(lang) }?.let { return it.label }
        val n = Locale.forLanguageTag(lang).getDisplayLanguage(ES)
        return if (n.isNotEmpty() && !n.equals(lang, true)) n.replaceFirstChar { it.uppercase(ES) } else lang.uppercase(Locale.ROOT)
    }

    /** Del nombre de la pista sólo se saca lo que añade algo; el nombre entero, sólo si aun así quedan dos iguales */
    private fun labels(titles: List<String>, parts: List<List<String>>): List<String> {
        val l = parts.map { it.joinToString(" · ") }
        return l.mapIndexed { i, x -> if (l.count { it == x } > 1 && titles[i].isNotBlank()) "$x (${titles[i]})" else x }
    }
    private fun extras(title: String) = listOfNotNull(
        "para sordos".takeIf { Regex("\\b(sdh|cc)\\b|sordos|hearing", RegexOption.IGNORE_CASE).containsMatchIn(title) },
        "latino".takeIf { Regex("latin|latino|\\blat\\b|m[eé]xic|419", RegexOption.IGNORE_CASE).containsMatchIn(title) },
        "comentarios".takeIf { Regex("coment|commentary", RegexOption.IGNORE_CASE).containsMatchIn(title) }
    )
    private val CHANNELS = mapOf(1 to "mono", 2 to "estéreo", 6 to "5.1", 7 to "6.1", 8 to "7.1")

    fun audioLabels(l: List<AudioTrack>) = labels(l.map { it.title }, l.mapIndexed { i, x -> listOf(language(x.lang).ifEmpty { "Pista ${i + 1}" }) + extras(x.title) + listOfNotNull(CHANNELS[x.channels]) })
    fun subLabels(l: List<SubTrack>) = labels(l.map { it.title }, l.mapIndexed { i, x -> listOf(language(x.lang).ifEmpty { "Subtítulos ${i + 1}" }) + listOfNotNull("forzados".takeIf { x.forced }) + extras(x.title) })

    /** Lo que pondría el reproductor sin elegir nada (con [audio], con esa pista), según Ajustes */
    fun auto(info: MediaInfo, audioLang: String?, subLang: String?, subMode: String, audio: Int? = null): TrackPick {
        val a = audio ?: info.audio.indexOfFirst { code(it.lang) == audioLang }.takeIf { it >= 0 } ?: info.audio.indexOfFirst { it.def }.coerceAtLeast(0)
        val subs = if (subMode == "off" || subLang == "none") emptyList() else info.subs.filter { code(it.lang) == subLang }
        val full = subs.firstOrNull { !it.forced }; val forced = subs.firstOrNull { it.forced }
        val pick = if (subMode == "foreign" && info.audio.getOrNull(a)?.let { code(it.lang) } == subLang) forced else full ?: forced
        return TrackPick(a, pick?.key ?: OFF)
    }

    /**
     * La pista de subtítulos del reproductor para [key]. [tracks]: las suyas, en orden, con la posición del archivo de
     * al lado del que viene cada una (null: de dentro del vídeo). null si no está
     */
    fun <T> find(key: String, tracks: List<Pair<T, Int?>>): T? {
        val n = key.drop(1).toIntOrNull() ?: return null
        return if (key.startsWith("x")) tracks.firstOrNull { it.second == n }?.first else tracks.filter { it.second == null }.getOrNull(n)?.first
    }
}
