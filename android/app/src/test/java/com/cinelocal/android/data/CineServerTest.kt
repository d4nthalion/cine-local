package com.cinelocal.android.data

import kotlinx.serialization.json.Json
import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.int
import kotlinx.serialization.json.jsonObject
import kotlinx.serialization.json.jsonPrimitive
import okhttp3.MediaType.Companion.toMediaType
import okhttp3.OkHttpClient
import okhttp3.Protocol
import okhttp3.Request
import okhttp3.Response
import okhttp3.ResponseBody.Companion.toResponseBody
import okio.Buffer
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Assert.fail
import org.junit.Test
import java.io.IOException

class CineServerTest {

    /** Cliente que no sale a la red: guarda la petición y contesta [code] con [body] */
    private fun fake(code: Int = 200, body: String = """{"items":[],"pending":0}""", sent: MutableList<Request>) =
        OkHttpClient.Builder().addInterceptor { chain ->
            sent += chain.request()
            Response.Builder().request(chain.request()).protocol(Protocol.HTTP_1_1).code(code).message("x")
                .body(body.toResponseBody("application/json".toMediaType())).build()
        }.build()

    private fun bodyOf(r: Request): JsonObject = Json.parseToJsonElement(Buffer().also { r.body!!.writeTo(it) }.readUtf8()).jsonObject

    @Test fun createRequestGoesToServerRequests() {
        val sent = mutableListOf<Request>()
        CineServer("https://cine.example.com", "tok", fake(sent = sent))
            .createRequest(438631, "Dune: \"Parte\" Dos", 2024, "https://image.tmdb.org/t/p/w342/x.jpg", "En mi watchlist de Letterboxd")
        val r = sent.single()
        assertEquals("https://cine.example.com/api/requests", r.url.toString())
        assertEquals("POST", r.method)
        assertEquals("Bearer tok", r.header("Authorization"))
        assertEquals("1", r.header("X-CineLocal"))
        val b = bodyOf(r)
        assertEquals("create", b["op"]!!.jsonPrimitive.content)
        val e = b["entry"]!!.jsonObject
        assertEquals(438631, e["tmdb"]!!.jsonPrimitive.int)
        assertEquals("movie", e["type"]!!.jsonPrimitive.content)
        assertEquals("Dune: \"Parte\" Dos", e["title"]!!.jsonPrimitive.content)
        assertEquals(2024, e["year"]!!.jsonPrimitive.int)
        assertEquals("https://image.tmdb.org/t/p/w342/x.jpg", e["poster"]!!.jsonPrimitive.content)
        assertEquals("En mi watchlist de Letterboxd", e["note"]!!.jsonPrimitive.content)
    }

    @Test fun createRequestWithoutOptionalFields() {
        val sent = mutableListOf<Request>()
        CineServer("https://cine.example.com", "tok", fake(sent = sent)).createRequest(1, "X", null, null, null)
        val e = bodyOf(sent.single())["entry"]!!.jsonObject
        assertFalse("year" in e || "poster" in e || "note" in e)
    }

    @Test fun serverErrorIsShown() {
        val sent = mutableListOf<Request>()
        try {
            CineServer("https://cine.example.com", "tok", fake(400, """{"ok":false,"error":"Tienes ya 50 peticiones pendientes"}""", sent))
                .createRequest(1, "X", null, null, null)
            fail("debería fallar")
        } catch (e: IOException) {
            assertTrue(e.message!!.contains("50 peticiones"))
        }
    }

    @Test fun bibliotecaConOcultasNotasYProximosEpisodios() {
        val body = """{"items":[{"id":"s1","type":"series","path":"S","title":"Magos","seasons":[1],"meta":{"tmdbId":7,"title":"Magos","status":"Returning Series",
            "seasons":{"1":{"episodes":{"2":{"name":"Dos","airDate":"2027-01-03"}}}},"coming":{"season":2,"name":"T2","airDate":"2027-05-01","episodes":{"1":{"name":"Uno","airDate":"2027-05-01"}}}}}],
            "hidden":{"movie:603":1766700000000},"ratingScale":"detail",
            "ratings":{"movie:603":{"mode":"detail","personal":8,"aspects":{"guion":6},"mean":6,"v":70,"at":1,"t":{"title":"Matrix"}},"movie:1":"rara"}}"""
        val r = CineServer("https://cine.example.com", "tok", fake(body = body, sent = mutableListOf())).library()
        assertEquals(setOf("movie:603"), r.hidden.keys)
        assertEquals("detail", r.ratings.scale)
        assertEquals(setOf("movie:603"), r.ratings.all.keys)   // la que no se entiende no estropea lo demás
        assertEquals(6.0, r.ratings.all["movie:603"]!!.aspects["guion"]!!, 0.0)
        val m = r.meta["s1"]!!
        assertEquals(2, m.coming!!.season)
        assertEquals("2027-05-01", m.coming!!.episodes[1]!!.airDate)
        // un servidor de antes: sin nada de eso
        val old = CineServer("https://cine.example.com", "tok", fake(body = """{"items":[]}""", sent = mutableListOf())).library()
        assertTrue(old.hidden.isEmpty() && old.ratings.all.isEmpty())
        assertEquals("stars", old.ratings.scale)
    }

    @Test fun ocultarPuntuarYVersiones() {
        val sent = mutableListOf<Request>()
        val sv = CineServer("https://cine.example.com", "tok", fake(body = """{"movie:603":5}""", sent = sent))
        assertEquals(mapOf("movie:603" to 5L), sv.hideTitles(listOf("movie:603"), undo = true))
        assertEquals("/api/hidden", sent[0].url.encodedPath)
        assertEquals("""{"keys":["movie:603"],"undo":true}""", bodyOf(sent[0]).toString())

        val e = com.cinelocal.android.core.ListEntry("movie:603", 603, null, "movie", "Matrix", 1999, null)
        sv.rate(e, com.cinelocal.android.core.Rating.of("detail", 8.5, mapOf("guion" to 6.0)))
        val b = bodyOf(sent[1])
        assertEquals("movie:603", b["key"]!!.jsonPrimitive.content)
        assertEquals("""{"mode":"detail","personal":8.5,"aspects":{"guion":6.0}}""", b["rating"].toString())
        sv.rate(e, null)
        assertEquals("null", bodyOf(sent[2])["rating"].toString())

        AdminApi(sv).download("h", AdminApi.Target(1585, "movie", "Qué bello es vivir", 1946), "", "En color")
        assertEquals("En color", bodyOf(sent[3])["version"]!!.jsonPrimitive.content)
        AdminApi(sv).download("h", null, "")
        assertFalse("version" in bodyOf(sent[4]))
        AdminApi(sv).place("h", AdminApi.Target(1585, "movie", "X", null), null, null, null, "4K")
        assertEquals("4K", bodyOf(sent[5])["version"]!!.jsonPrimitive.content)
    }

    @Test fun perfilConHuecosYObjetivos() {
        val body = """{"user":"ana","mine":true,"name":"Ana","photo":"/api/collection-image/x.jpg","movies":[{"key":"movie:603","tmdb":603,"type":"movie","title":"Matrix","year":1999,"poster":null},null,{"key":"id:ab","id":"ab","type":"movie","title":"X","year":null}],
            "since":null,"stats":{"year":2026,"movies":3,"hours":12},"recent":[{"key":"series:7","type":"series","item":null,"title":"S","episodes":3,"label":"T1 · E1–E3","at":5,"score":85.5}],
            "goals":[{"id":"g","kind":"set","title":"K","items":[{"key":"movie:1","tmdb":1,"type":"movie","title":"A"}],"progress":{"done":0,"total":1,"before":0,"items":{"movie:1":"todo"},"doneAt":null,"status":"open"}}],
            "plan":null,"yearStats":null,"days":{"year":2026,"from":"2026-01-01","to":"2026-01-02","minutes":{"2026-01-01":90}},"achievements":[{"id":"classic","icon":"clock","name":"C","got":false}],"watching":null,"showcase":[]}"""
        val sent = mutableListOf<Request>()
        val sv = CineServer("https://cine.example.com", "tok", fake(body = body, sent = sent))
        val p = sv.profile("ana")
        assertEquals("https://cine.example.com/api/profile/ana", sent[0].url.toString())
        assertEquals(listOf("Matrix", null, "X"), p.movies.map { it?.title })
        assertEquals("T1 · E1–E3", p.recent.single().label); assertEquals("todo", p.goals.single().progress.items["movie:1"])
        // se guarda y se vuelve a leer igual (con sus huecos)
        assertEquals(p, JsonStore.json.decodeFromString(com.cinelocal.android.core.Profile.serializer(), JsonStore.json.encodeToString(com.cinelocal.android.core.Profile.serializer(), p)))
        // favoritas: con los huecos y las carátulas propias sin el dominio
        sv.setProfile(kotlinx.serialization.json.buildJsonObject { put("movies", sv.entries(listOf(null, p.movies[0]!!.copy(poster = "https://cine.example.com/api/collection-image/y.jpg")))) })
        val m = bodyOf(sent[1])["movies"] as kotlinx.serialization.json.JsonArray
        assertEquals(kotlinx.serialization.json.JsonNull, m[0])
        assertEquals("/api/collection-image/y.jpg", m[1].jsonObject["poster"]!!.jsonPrimitive.content)
        assertEquals("movie", m[1].jsonObject["type"]!!.jsonPrimitive.content)
        sv.saveGoal(com.cinelocal.android.core.Goal(kind = "count", title = "R", target = 50, year = 2027))
        val g = bodyOf(sent[2])["goal"]!!.jsonObject
        assertEquals(50, g["target"]!!.jsonPrimitive.int); assertFalse("items" in g || "id" in g)
        sv.setProfileImage("photo", byteArrayOf(-1, -40, -1))
        assertEquals("data:image/jpeg;base64,/9j/", bodyOf(sent[3])["data"]!!.jsonPrimitive.content)
    }
}
