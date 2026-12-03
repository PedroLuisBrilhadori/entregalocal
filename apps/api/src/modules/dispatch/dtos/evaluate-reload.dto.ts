import { IsUUID } from 'class-validator';

export class EvaluateReloadDto {
  @IsUUID()
  companyId!: string;

  /** order that became ready at the store and wants a courier */
  @IsUUID()
  newOrderId!: string;
}
