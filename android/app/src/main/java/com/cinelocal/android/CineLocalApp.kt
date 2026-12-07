package com.cinelocal.android

import android.app.Application
import coil.ImageLoader
import coil.ImageLoaderFactory
import com.cinelocal.android.data.Repository
import com.cinelocal.android.data.Push
import com.cinelocal.android.data.RequestNotifier

class CineLocalApp : Application(), ImageLoaderFactory {
    lateinit var repo: Repository
        private set

    override fun onCreate() {
        super.onCreate()
        repo = Repository(this)
        // antes que nada: si Android abre la app para entregar un push, Firebase tiene que estar en marcha
        Push.restore(this)
        RequestNotifier.schedule(this)
    }

    /** Las imágenes entran con un fundido de 220 ms */
    override fun newImageLoader(): ImageLoader = ImageLoader.Builder(this).crossfade(220).respectCacheHeaders(false).build()
}

val android.content.Context.repo: Repository get() = (applicationContext as CineLocalApp).repo
