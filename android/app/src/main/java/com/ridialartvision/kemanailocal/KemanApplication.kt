package com.ridialartvision.kemanailocal

import android.app.Application
import androidx.room.Room
import com.ridialartvision.kemanailocal.rag.DocumentExtractors
import com.ridialartvision.kemanailocal.rag.KemanDatabase

class KemanApplication : Application() {

    val database: KemanDatabase by lazy {
        Room.databaseBuilder(
            applicationContext,
            KemanDatabase::class.java,
            KemanDatabase.DB_NAME
        ).build()
    }

    override fun onCreate() {
        super.onCreate()
        DocumentExtractors.initPdfBox(this)
    }
}
