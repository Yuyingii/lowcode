import { Module } from '@nestjs/common';
import { AppController } from './app.controller.js';
import { AppService } from './app.service.js';
import { MaterialsModule } from './materials/materials.module.js';
import { PagesModule } from './pages/pages.module.js';
import { PrismaModule } from './prisma/prisma.module.js';

@Module({
  imports: [PrismaModule, MaterialsModule, PagesModule],
  controllers: [AppController],
  providers: [AppService],
})
export class AppModule {}
