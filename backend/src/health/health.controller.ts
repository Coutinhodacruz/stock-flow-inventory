import { Controller, Get, ServiceUnavailableException} from '@nestjs/common';
import { HealthService } from './health.service.js';

@Controller('/')
export class HealthController{
    constructor(private readonly healthService: HealthService) {};

    @Get('health')
    getHealth(): object {
        return { status : "ok"}
    }

    @Get('ready')
    async ready(): Promise<any> {
        try {
            await this.healthService.checkDatabase();
            return { status: 'ready' }
        } catch (error) {
            throw new ServiceUnavailableException({ status: 'not_ready' })
        }
    }

}
